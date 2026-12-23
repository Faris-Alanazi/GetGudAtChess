// The coach's safety net with a stubbed model (no network, no keys, no real engine).
// All data goes to a scratch folder; the user's local-data is never touched.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameRecord } from '../../src/contracts/types';
import type { CoachEvent } from '../../src/coach/protocol';
import { sanToWords } from '../../src/coach/protocol';
import { requestOf, runChatTurn } from './chat';
import { checkSentence, findMentions, playMove, takeSentences } from './check';
import { COL, save, setDataDir } from './data';
import { setAppRoot } from './env';
import type { CoachEngine } from './nodeEngine';
import { FALLBACK_LINE } from './reply';
import { scripted } from './scripted';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const appRoot = fileURLToPath(new URL('../..', import.meta.url));
let dir = '';

const game: GameRecord = {
  id: 'test-game-1', source: 'app', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 *', playedAt: Date.now(),
  timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3, speed: 'blitz', rated: false,
  playerColor: 'white', playerName: 'Me', opponentName: 'Bot', result: 'win', termination: 'other', plyCount: 7,
};

const engine: CoachEngine = { analyse: async () => [], close: () => {} };

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-test-'));
  setAppRoot(appRoot);
  setDataDir(dir);
  await save('games', game);
});

afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

describe('reading moves in sentences', () => {
  it('finds SAN, spoken moves and piece placements', () => {
    const m = findMentions('Play Nf3, then the knight goes to g5 and takes on f7. Your bishop on c4 helps. 1. e4 is fine.');
    expect(m.map((x) => x.kind)).toEqual(['san', 'san', 'spoken', 'spoken', 'placement']);
  });

  it('allows legal moves and moves from the facts, stops the rest', () => {
    const ctx = { positions: [START], knownPositions: [], allowedSans: new Set(['Bb5']) };
    expect(checkSentence('Knight to f3 is natural.', ctx).ok).toBe(true);
    expect(checkSentence('Black can answer knight to f6.', ctx).ok).toBe(true); // the other side's move
    expect(checkSentence('Later, bishop to b5 pins it.', ctx).ok).toBe(true); // from a tool result
    expect(checkSentence('Now Qh5 wins.', ctx).ok).toBe(false);
    expect(checkSentence('The queen goes to h4.', ctx).ok).toBe(false);
    expect(checkSentence('Your knight on e5 is strong.', ctx).ok).toBe(false);
    expect(checkSentence('Your knight on g1 still sleeps.', ctx).ok).toBe(true);
  });

  it('stops praise of a move the engine calls a blunder', () => {
    const ctx = { positions: [START], knownPositions: [], allowedSans: new Set(['Nd4']), gameLabels: new Map([['Nd4', 'blunder' as const]]) };
    expect(checkSentence('Nd4 was a good move.', ctx).ok).toBe(false);
    expect(checkSentence('Nd4 was a blunder.', ctx).ok).toBe(true);
  });

  it('splits streamed text into sentences without breaking move numbers', () => {
    const r = takeSentences('After 12. Nf3 you are fine. Next', false);
    expect(r.sentences).toEqual(['After 12. Nf3 you are fine.']);
    expect(r.rest).toBe(' Next');
  });

  it('speaks moves in words, including promotion and castling', () => {
    expect(sanToWords('Nxe5+')).toBe('knight takes on e5, check');
    expect(sanToWords('e8=Q#')).toBe('pawn to e8, becomes a queen, checkmate');
    expect(sanToWords('O-O')).toBe('castling short');
    expect(playMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q')?.san).toBe('a8=Q+');
  });
});

describe('the chat loop with a stubbed model', () => {
  it('refuses illegal board actions and withholds a sentence that names an illegal move', async () => {
    const events: CoachEvent[] = [];
    const stream = scripted([
      {
        text: ['Let me show you.'],
        tools: [
          { name: 'show_line', input: { moves: ['e4', 'Ke3'], from_ply: 0 } },
          { name: 'draw', input: { arrows: [{ from: 'e2', to: 'e6' }] } },
          { name: 'go_to_move', input: { ply: 99 } },
        ],
      },
      { text: ['Look at this position.', 'Then the queen goes to h4.', 'And that wins.'] },
      { text: ['Let me put that better.', 'The pawn goes to e4 first.'] },
    ]);
    const s = await runChatTurn(
      { sessionId: 'test-session-1', gameId: game.id, message: 'Tell me more: walk me through this game', board: { fen: START, ply: 0, inSideLine: false } },
      (e) => events.push(e),
      { stream, engine },
    );
    const said = events.filter((e) => e.type === 'sentence').map((e) => (e as { text: string }).text);
    // "Tell me more" allows four sentences; the withheld one is replaced by the rephrased ones
    expect(said).toEqual(['Let me show you.', 'Look at this position.', 'Let me put that better.', 'The pawn goes to e4 first.']);
    expect(s.droppedSentences ?? 0).toBe(0);
    const incidents = events.filter((e) => e.type === 'incident') as { kind: string; reason: string }[];
    expect(incidents.map((i) => i.kind)).toEqual(['refused_action', 'refused_action', 'bad_tool_input', 'withheld_sentence']);
    expect(incidents[0].reason).toContain('Ke3');
    expect(events.some((e) => e.type === 'action')).toBe(false);
    expect(events.at(-1)?.type).toBe('done');
    expect(stream.calls).toBe(3);
    // every refused tool call got an error result, and the coach was told about the stopped sentence
    const results = s.messages[2].content as { type: string; is_error?: boolean }[];
    expect(results.filter((r) => r.type === 'tool_result').every((r) => r.is_error)).toBe(true);
    const told = JSON.stringify(s.messages[4]);
    expect(told).toContain('[App check]');
    expect(told).toContain('queen goes to h4');
    // incidents are saved for the player to see
    expect(readdirSync(path.join(dir, COL.incidents)).length).toBe(4);
    expect(s.incidents).toBe(4);
    expect(s.costUsd).toBeGreaterThan(0);
  });

  it('forwards a legal action, and says a safe line after two failed rephrasings', async () => {
    const events: CoachEvent[] = [];
    const stream = scripted([
      { tools: [{ name: 'show_line', input: { moves: ['e4', 'e5', 'Nf3'], from_ply: 0 } }] },
      { text: ['Now Qh5xf7 is mate.'] },
    ]);
    await runChatTurn(
      { sessionId: 'test-session-2', gameId: game.id, message: 'Show me', board: { fen: START, ply: 0, inSideLine: false } },
      (e) => events.push(e),
      { stream, engine },
    );
    const actions = events.filter((e) => e.type === 'action') as { action: { type: string; moves?: { san: string }[] } }[];
    expect(actions).toHaveLength(1);
    expect(actions[0].action.moves?.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    const said = events.filter((e) => e.type === 'sentence').map((e) => (e as { text: string }).text);
    expect(said).toEqual([FALLBACK_LINE]);
    expect(stream.calls).toBe(4); // one tool round, then the first try and two rephrasings
    const kinds = (events.filter((e) => e.type === 'incident') as { kind: string }[]).map((i) => i.kind);
    expect(kinds).toEqual(['withheld_sentence', 'withheld_sentence', 'withheld_sentence', 'fallback_line']);
  });
});

describe('what the page sends', () => {
  it('arrives whole, and an unknown kind of talk is one about a saved game', () => {
    const body = { sessionId: 's', gameId: 'g', message: 'hm', board: { fen: START, ply: 0, inSideLine: false }, mode: 'lesson', said: [{ who: 'you', text: 'x' }], lesson: { ply: 1 }, play: { moves: [] }, style: 'roast' };
    expect(requestOf('s', body)).toEqual(body);
    expect(requestOf('s', { mode: 'quiz', gameId: 7 })).toMatchObject({ mode: 'review', message: '', gameId: undefined });
  });
});
