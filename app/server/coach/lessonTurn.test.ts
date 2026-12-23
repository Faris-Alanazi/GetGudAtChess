// Made-up lesson talks, from his words to what the page hears: an answer, half an answer, a question, a joke, "I don't know",
// a wrong move, a take-back. Nothing is given away, and nothing breaks when the model answers badly. No real model here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import type { CoachEvent, LessonStep, LessonTurn } from '../../src/coach/protocol';
import { SLIPS, game } from '../../src/coach/brain/fixture';
import { runChatTurn, type ChatRequest } from './chat';
import { save, setDataDir } from './data';
import { setAppRoot } from './env';
import { openMessage, sceneOf } from './lessonFacts';
import { SAFE_LINES } from './lessonHear';
import type { CoachEngine } from './nodeEngine';
import { DECLINED_LINE } from './reply';
import { lastSent, scripted, type Scripted, type Step } from './scripted';

const engine: CoachEngine = {
  analyse: async (fen) => (!/[bBnN]/.test(fen.split(' ')[0]) ? [{ uci: 'e1d2', san: 'Kd2', win: 8, pv: ['e1d2'], depth: 18 }]
    : fen.split(' ')[1] === 'w' ? [{ uci: 'f1c4', san: 'Bc4', win: 55, pv: ['f1c4', 'f8c5'], depth: 18 }]
    : [{ uci: 'c6e5', san: 'Nxe5', win: 90, pv: ['c6e5', 'd2d4', 'e5c6'], depth: 18 }]),
  close: () => {},
};
let dir = '';
/** His knight walks into a pawn (move 11), then a fork he missed (move 21). */
const { g, a } = game([{ ...SLIPS.intoTake, ply: 21, spent: 4, clock: 300 }, { ...SLIPS.fork, ply: 41 }], { playerColor: 'white', opponentName: 'Bot', openingName: 'Italian Game', pgn: '' });

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-lesson-turn-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
  await save('games', g as GameRecord);
  await save('analyses', a as GameAnalysis);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

const ASKED: Record<string, string> = { mind: 'What did you have in mind with Ne5?', find: 'You let go of the piece. What do they play now?', show_plan: 'What did you want to play next?', show_fear: 'Which move of theirs were you worried about?' };
const turn = (over: Partial<LessonTurn> = {}): LessonTurn => {
  const open = over.open === undefined ? 'find' : over.open;
  return { ply: 21, i: 1, of: 2, style: 'straight', open, ...(open && ASKED[open] ? { asked: ASKED[open] } : {}), talk: [], fen: SLIPS.intoTake.fen, ...over };
};
const act = (input: unknown): Step => ({ tools: [{ name: 'lesson_step', input }] });

let n = 0;
async function say(words: string, steps: Step[] | Scripted, over: Partial<LessonTurn> = {}, more: Partial<ChatRequest> = {}) {
  const stream = Array.isArray(steps) ? scripted(steps) : steps;
  const events: CoachEvent[] = [];
  const s = await runChatTurn({ sessionId: `lesson-${n++}`, gameId: 'g', message: words, mode: 'lesson', lesson: turn(over), ...more }, (e) => events.push(e), { stream, engine, skipCap: true });
  const did = events.flatMap((e) => (e.type === 'action' && e.action.type === 'lesson' ? [{ step: e.action.step, say: e.action.say }] : []));
  return { s, stream, events, kinds: events.map((e) => e.type), said: events.flatMap((e) => (e.type === 'sentence' ? [e.text] : [])), did, step: did[0]?.step as LessonStep | undefined };
}

describe('his words, while a question is open', () => {
  it('an answer becomes a step, with a few words that show he was understood', async () => {
    const r = await say('uh I wanted to go for his pawn on d6 or something', [act({ do: 'answer', mind: 'win', say: 'So you were after something.' })], { open: 'mind' });
    expect(r.step).toEqual({ do: 'answer', mind: 'win' });
    expect(r.did[0].say).toBe('So you were after something.');
    expect(r.kinds).toEqual(['action', 'usage', 'done']);
    expect(r.s.transcript.map((t) => [t.role, t.text])).toEqual([['owner', 'uh I wanted to go for his pawn on d6 or something'], ['coach', 'So you were after something.']]);
  });

  it('is asked quickly and cheaply: one page, one tool, one step, and nothing about him', async () => {
    const { stream: { seen: [p] } } = await say('nothing really', [act({ do: 'answer', mind: 'none' })], { open: 'mind' });
    expect(p.output_config?.effort).toBe('low');
    expect(p.tools?.map((t) => 'name' in t && t.name)).toEqual(['lesson_step']);
    expect(p.tool_choice).toEqual({ type: 'auto', disable_parallel_tool_use: true });
    expect(p.system).toHaveLength(1);
    expect(JSON.stringify(p.system)).not.toContain('player file (facts');
    expect(p.messages).toHaveLength(1);
  });

  it('a move he names is checked on the board it belongs to; right or wrong is the page\'s business', async () => {
    expect((await say('he takes my knight right?', [act({ do: 'answer', move: 'dxe5' })])).step).toEqual({ do: 'answer', uci: 'd6e5' });
    expect((await say('the king goes to e7', [act({ do: 'answer', move: 'Ke7' })])).step).toEqual({ do: 'answer', uci: 'e8e7' });
  });

  it('half an answer: he is asked which, and the question stays open', async () => {
    const king = await say('something with the king', [act({ do: 'which' })]);
    expect(king.said).toEqual(['Where does the king go?']);
    expect(king.did).toEqual([]);
    const fork = await say('a check with the knight', [act({ do: 'which' })], { ply: 41, i: 2, fen: SLIPS.fork.fen });
    expect(fork.step).toEqual({ do: 'which', moves: expect.arrayContaining(['b5c7', 'b5d6']) });
    expect(fork.said).toEqual([]);
  });

  it('a question or a joke gets a sentence, and no step', async () => {
    const why = await say('why would he do that', [{ text: ['That is exactly what I want you to find.', 'Do you want a hint?'] }]);
    expect(why.kinds).toEqual(['sentence', 'sentence', 'usage', 'done']);
    expect(why.did).toEqual([]);
    expect((await say('my grandmother would have seen that', [{ text: ['Then bring her next time.'] }])).said).toEqual(['Then bring her next time.']);
  });

  it('"I don\'t know" brings a hint, and the answer only when he asks for it', async () => {
    expect((await say('no idea', [act({ do: 'hint' })])).step).toEqual({ do: 'hint' });
    const pushed = await say('no idea', [act({ do: 'show' }), act({ do: 'hint' })]);
    expect(pushed.step).toEqual({ do: 'hint' });
    expect(pushed.stream.calls).toBe(2);
    expect((await say('I dunno just tell me', [act({ do: 'show' })])).step).toEqual({ do: 'show' });
  });

  it('a move that cannot be played is sent back, and he is told in words', async () => {
    // the board says why: that is his answer, and the coach is not asked again
    const known = await say('the queen takes it', [act({ do: 'answer', move: 'Qxe5' })]);
    expect(known.said).toEqual(['They have no queen left on the board. Try another one.']);
    expect(known.did).toEqual([]);
    expect(known.stream.calls).toBe(1);
    // nobody can tell which move he meant
    const r = await say('that other thing over there', [act({ do: 'answer', move: 'Qxe5' }), { text: ['Which piece do you mean?'] }]);
    expect(r.said).toEqual(['Which piece do you mean?']);
    expect(r.did).toEqual([]);
    expect(lastSent(r.stream.seen[1])).toContain('cannot be played on this board');
    expect(r.kinds).toEqual(['incident', 'sentence', 'usage', 'done']);
  });

  it('he can take back what was understood, and the same words count again as the answer', async () => {
    const before = { open: 'mind' as const, asked: ASKED.mind, took: 'I wanted to win something' };
    const words = 'no that\'s not what I meant, I was scared of the pawn';
    const back = await say(words, [act({ do: 'back' })], { open: 'show_plan', before }, { sessionId: 'lesson-back' });
    expect(back.step).toEqual({ do: 'back' });
    const again = await say(words, [act({ do: 'answer', mind: 'fear' })], { open: 'mind' }, { sessionId: 'lesson-back' });
    expect(again.step).toEqual({ do: 'answer', mind: 'fear' });
    expect(again.s.transcript.map((t) => t.text)).toEqual([words]);
    // nothing to take back: the coach is told so
    const none = await say('no', [act({ do: 'back' }), { text: ['Then tell me in your own words.'] }], { open: 'mind' });
    expect(none.said).toEqual(['Then tell me in your own words.']);
  });

  it('a doubt is told once; when the coach stays with its reading, it stands', async () => {
    const r = await say('the pawn', [act({ do: 'answer', move: 'dxe5' }), act({ do: 'answer', move: 'dxe5' })]);
    expect(r.step).toEqual({ do: 'answer', uci: 'd6e5' });
    expect(lastSent(r.stream.seen[1])).toContain('only named a piece');
    expect(r.kinds).toEqual(['action', 'usage', 'done']);
    // another doubtful reading each time: then he is asked for the move itself
    const lost = await say('hm', [act({ do: 'answer', move: 'dxe5' }), act({ do: 'answer', move: 'd5' }), act({ do: 'answer', move: 'Ke7' })]);
    expect(lost.said).toEqual([SAFE_LINES.find]);
  });
});

describe('nothing is given away', () => {
  it('the coach is not told the answer: another answer to the same position would read the same', async () => {
    for (const open of ['mind', 'show_plan', 'show_fear', 'find'] as const) {
      const { scene } = await sceneOf({ gameId: 'g', lesson: turn({ open }) }, engine);
      const other = { ...scene, later: [40], m: { ...scene.m, cost: 1, winAfter: 59, best: { uci: 'e1e2', san: 'Ke2', line: ['e1e2'] }, refutation: ['e8e7'], why: { kind: 'quiet', steps: [] } as never, lines: [], spot: undefined } };
      expect(openMessage(other, 'hm')).toBe(openMessage(scene, 'hm'));
    }
  });

  it('a sentence that names it, or judges him, never reaches him', async () => {
    const r = await say('is it the king?', [{ text: ['Look at the pawn on d6.'] }, { text: ['No, it is not the king.'] }, { text: ['That is what I want you to find.'] }]);
    expect(r.said).toEqual(['That is what I want you to find.']);
    expect(r.kinds.filter((k) => k === 'incident')).toHaveLength(2);
    expect(lastSent(r.stream.seen[1])).toContain('Not shown');
    expect(lastSent(r.stream.seen[2])).toContain('verdict');
  });

  it('what is harmless beside it is kept', async () => {
    const r = await say('hm why', [{ text: ['Good question.', 'The pawn takes your knight.'] }]);
    expect(r.said).toEqual(['Good question.']);
    expect(r.stream.calls).toBe(1);
  });

  it('three bad tries: a safe line, and the question stays open', async () => {
    const r = await say('is it the king?', [{ text: ['Yes!'] }, { text: ['The pawn takes it.'] }, { text: ['Look at d6.'] }, { text: ['never asked'] }]);
    expect(r.said).toEqual([SAFE_LINES.find]);
    expect(r.did).toEqual([]);
    expect(r.stream.calls).toBe(3);
  });

  it('before the question is asked nothing is told either', async () => {
    const r = await say('so was it bad?', [{ text: ['The pawn takes your knight.'] }, act({ do: 'next' })], { open: null, hidden: true });
    expect(r.said).toEqual([]);
    expect(r.step).toEqual({ do: 'next' });
  });
});

describe('when the model answers badly', () => {
  it('the open question asked again is the page\'s own step', async () => {
    const r = await say('what?', [{ text: ['What do they play now?'] }]);
    expect(r.step).toEqual({ do: 'repeat' });
    expect(r.said).toEqual([]);
  });

  it('"got it" or a promise without the step is sent back once', async () => {
    const got = await say('free pawn', [{ text: ['Got it, you wanted the pawn.'] }, act({ do: 'answer', mind: 'win' })], { open: 'mind' });
    expect(got.step).toEqual({ do: 'answer', mind: 'win' });
    expect(got.said).toEqual([]);
    const promise = await say('just tell me', [{ text: ['Sure, I\'ll show you.'] }, act({ do: 'show' })]);
    expect(promise.step).toEqual({ do: 'show' });
    // it stays with its sentence: then he hears it
    const stays = await say('hm', [{ text: ['I see.'] }, { text: ['I see.'] }], { open: 'mind' });
    expect(stays.said).toEqual(['I see.']);
  });

  it('an empty, broken or cut off reply is asked for again', async () => {
    const r = await say('he takes it', [{ content: [] }, { content: [{ type: 'text', text: '{"do":' }], stop: 'schema_enforcement_failed' }, act({ do: 'answer', move: 'dxe5' })]);
    expect(r.step).toEqual({ do: 'answer', uci: 'd6e5' });
    const cut = await say('he takes it', [{ tools: [{ name: 'lesson_step', input: {} }], stop: 'max_tokens' }, act({ do: 'answer', move: 'dxe5' })]);
    expect(cut.step).toEqual({ do: 'answer', uci: 'd6e5' });
    expect(cut.kinds).toEqual(['action', 'usage', 'done']);
  });

  it('nonsense in the tool, or a reply that is declined: he hears a safe line', async () => {
    for (const steps of [[act(null)], [act({ do: 'dance' })], [act({ do: 'answer', move: 5 })], [{ content: [], stop: 'refusal' }], [{ content: [] }]] as Step[][]) {
      const r = await say('hm', steps);
      expect(r.said).toEqual([SAFE_LINES.find]);
      expect(r.kinds.slice(-2)).toEqual(['usage', 'done']);
    }
  });

  it('no line to the service: a plain error, and nothing of the lesson has moved', async () => {
    const r = await say('hm', [{ fail: new Error('no line') }]);
    expect(r.kinds).toEqual(['error', 'usage', 'done']);
  });

  it('no words, no lesson, or a moment that is not there: an error before anything is spent', async () => {
    const stream = scripted([act({ do: 'hint' })]);
    await expect(say('  ', stream)).rejects.toThrow(/hear/);
    await expect(say('hm', stream, {}, { lesson: undefined })).rejects.toThrow(/thread/);
    await expect(say('hm', stream, { ply: 22 })).rejects.toThrow(/moment/);
    expect(stream.calls).toBe(0);
  });
});

describe('once the answer is out', () => {
  const out = { open: null, fen: SLIPS.intoTake.fen } as const;
  it('it may explain everything, with the drawing for each sentence, up to four of them', async () => {
    const r = await say('why can he take it', [{ text: ['The pawn on d6 takes your knight.', 'Nothing of yours takes back.', 'So the knight is gone.', 'Nd4 was the better square.', 'And one more.'] }], out);
    expect(r.said).toHaveLength(4);
    expect(r.said[3]).toBe('knight to d4 was the better square.'.replace(/^k/, 'K'));
    expect(r.kinds).toEqual(['sentence', 'sentence', 'sentence', 'sentence', 'usage', 'done']);
    const better = r.events.find((e) => e.type === 'sentence' && e.text.startsWith('Knight to d4'));
    expect(better && 'draw' in better && better.draw?.arrows).toEqual([{ from: 'f3', to: 'd4', color: 'green' }]);
    const [p] = r.stream.seen;
    expect(JSON.stringify(p.system)).toContain('player file (facts');
    expect(p.tools?.map((t) => 'name' in t && t.name)).toEqual(expect.arrayContaining(['evaluate_move', 'lesson_step']));
    expect(p.tools?.map((t) => 'name' in t && t.name)).not.toContain('get_game_overview');
  });

  it('a step he asks for ends the turn', async () => {
    const r = await say('ok got it, what else', [{ ...act({ do: 'next', say: 'On to the next one.' }) }], out);
    expect(r.did).toEqual([{ step: { do: 'next' }, say: 'On to the next one.' }]);
    expect(r.kinds).toEqual(['action', 'usage', 'done']);
    // a step that does not fit is refused, and it goes on in words
    const no = await say('show me a hint', [act({ do: 'hint' }), { text: ['The pawn simply takes your knight.'] }], out);
    expect(no.did).toEqual([]);
    expect(no.said).toEqual(['The pawn simply takes your knight.']);
  });

  it('what is said about one moment is one thread; the next moment begins another', async () => {
    const stream = scripted([{ text: ['The pawn takes your knight.'] }, { text: ['Then you have two pawns less.'] }, { text: ['A fork.'] }]);
    const id = { sessionId: 'lesson-thread' };
    await say('why', stream, out, id);
    const talk: LessonTurn['talk'] = [{ who: 'you', text: 'why' }, { who: 'coach', text: 'The pawn takes your knight.' }, { who: 'coach', text: 'This one was worth thirty points.' }];
    await say('and if I take back', stream, { ...out, talk }, id);
    const [, second] = stream.seen;
    expect(second.messages).toHaveLength(3);
    expect(lastSent(second)).toContain('This one was worth thirty points.');
    expect(lastSent(second)).not.toContain('The pawn takes your knight.');
    expect(lastSent(second)).not.toContain('What went wrong');
    const r = await say('what was that', stream, { ...out, ply: 41, i: 2, fen: SLIPS.fork.fen }, id);
    expect(stream.seen[2].messages).toHaveLength(1);
    expect(lastSent(stream.seen[2])).toContain('What went wrong');
    // everything that was sent can be read later
    expect(r.s.messages).toHaveLength(6);
  });

  it('a declined reply is answered with a plain line', async () => {
    expect((await say('x', [{ content: [], stop: 'refusal' }], out)).said).toEqual([DECLINED_LINE]);
  });

  it('the page asks for a reason the board does not show: he hears only the answer, and nothing stands there as his words', async () => {
    const ask = { ...out, reason: true };
    const r = await say('', [{ text: ['On d4 the knight stands safe.', 'On e5 the pawn on d6 takes it.'] }], ask);
    expect(r.said).toEqual(['On d4 the knight stands safe.', 'On e5 the pawn on d6 takes it.']);
    expect(r.s.transcript.map((t) => t.role)).toEqual(['coach', 'coach']);
    const sent = lastSent(r.stream.seen[0]);
    expect(sent).toMatch(/the player has said nothing.*the engine rates Nd4 higher than Ne5/);
    expect(sent).not.toContain('[The player says]');
  });
  it('finds it nothing right to say, then nothing is said: he has not asked', async () => {
    const ask = { ...out, reason: true };
    for (const steps of [[{ content: [], stop: 'refusal' }], [{ content: [] }], [{ text: ['Your queen on h5 hangs.'] }], [act({ do: 'next' })]] as Step[][]) {
      const r = await say('', steps, ask);
      expect(r.said).toEqual([]);
      expect(r.did).toEqual([]);
      expect(r.kinds.at(-1)).toBe('done');
    }
    // while a question is open there is nothing to explain, and without words nothing to hear
    await expect(say('', [{ text: ['No.'] }], { open: 'find', reason: true })).rejects.toThrow(/hear/);
  });

  const line = (input: unknown): Step => ({ tools: [{ name: 'show_line', input }] });
  const lineOf = (events: CoachEvent[]) => events.flatMap((e) => (e.type === 'action' && e.action.type === 'show_line' ? [e.action] : []))[0];
  it('it may play a line on the second board: from before his move, after it, after their reply, or from what he sees', async () => {
    const m = (await sceneOf({ gameId: 'g', lesson: turn(out) }, engine)).scene.m;
    const r = await say('show me how he takes it', [line({ from: 'after', moves: ['dxe5'], title: 'The pawn takes' }), { text: ['Nothing of yours takes back.'] }], out);
    expect(lineOf(r.events)).toEqual({ type: 'show_line', startFen: m.fenAfter, title: 'The pawn takes', moves: [{ uci: 'd6e5', san: 'dxe5', fen: expect.any(String) }] });
    expect(r.kinds).toEqual(['action', 'sentence', 'usage', 'done']);
    // the better move, played from the board before his move
    expect(lineOf((await say('and the better one?', [line({ from: 'before', moves: ['Nd4'] })], out)).events)?.startFen).toBe(m.fenBefore);
    // after their reply it is his turn again: what the engine found there may be shown
    const next = await say('and then?', [{ tools: [{ name: 'evaluate_position', input: { fen: lineOf(r.events)!.moves[0].fen } }] }, line({ from: 'reply', moves: ['Kd2'] })], out);
    expect(lineOf(next.events)).toMatchObject({ startFen: lineOf(r.events)!.moves[0].fen, moves: [{ san: 'Kd2' }] });
    // what he sees may be a board of his own
    const free = await say('and here?', [line({ from: 'now', moves: ['Nd4'] })], { ...out, fen: m.fenBefore });
    expect(lineOf(free.events)?.startFen).toBe(m.fenBefore);
  });

  it('a line that nobody checked is not shown', async () => {
    const bad = await say('show me', [line({ from: 'after', moves: ['Kd8'] }), line({ from: 'later', moves: ['dxe5'] }), line({ from: 'after', moves: ['Qxe5'] }), line(null), { text: ['The pawn takes your knight.'] }], out);
    expect(lineOf(bad.events)).toBeUndefined();
    expect(bad.said).toEqual(['The pawn takes your knight.']);
    expect(bad.kinds.filter((k) => k === 'incident')).toHaveLength(4);
    expect(lastSent(bad.stream.seen[1])).toContain('evaluate_move');
    expect(lastSent(bad.stream.seen[2])).toContain('before, after, reply, now');
  });
});

describe('in a game that is still going on', () => {
  const play = { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5'], playerColor: 'white', level: 3 };
  const after = 'r1bqkbnr/pppp1ppp/2n5/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3';
  const live = (words: string, steps: Step[], over: Partial<LessonTurn> = {}) => say(words, steps, { ply: 5, i: 1, of: 1, fen: after, ...over }, { gameId: undefined, play });

  it('the question is about his last move', async () => {
    const r = await live('his knight takes', [act({ do: 'answer', move: 'Nxe5' })]);
    expect(r.step).toEqual({ do: 'answer', uci: 'c6e5' });
    expect(r.s.gameId).toBeUndefined();
  });

  /** He has asked for the better move, and was sent back to look for it. */
  const asked: LessonTurn['talk'] = [{ who: 'you', text: 'what is the best move' }, { who: 'coach', text: 'Take your move back and look for it yourself first. Ask me once more, and I tell you.' }];

  it('the better move is his to find: told when he asks for it a second time, and no other move of his is named before', async () => {
    const steps = [{ text: ['Bishop to c4 was better.'] }, { text: ['You could play d4.'] }, { text: ['Their knight takes it for free.'] }];
    for (const words of ['oh no my knight', 'so what should I play instead']) {
      const quiet = await live(words, steps, { open: null });
      expect(quiet.said).toEqual(['Their knight takes it for free.']);
      expect(lastSent(quiet.stream.seen[0])).not.toMatch(/Bc4|c4\b/);
      expect(lastSent(quiet.stream.seen[1])).toContain('nobody has named it yet');
    }
    const told = await live('so what should I play instead', steps.slice(0, 1), { open: null, talk: asked });
    expect(told.said).toEqual(['Bishop to c4 was better.']);
    expect(lastSent(told.stream.seen[0])).toMatch(/second time.*The better move: Bc4\./);
    // he found it himself
    expect((await live('was bishop c4 better?', [{ text: ['Yes, bishop to c4 was better.'] }], { open: null })).said).toEqual(['Yes, bishop to c4 was better.']);
  });

  it('nor shown on the second board, nor told by a tool', async () => {
    const show: Step = { tools: [{ name: 'show_line', input: { from: 'before', moves: ['Bc4'] } }] };
    const look: Step = { tools: [{ name: 'evaluate_position', input: { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3' } }] };
    const quiet = await live('oh no my knight', [show, look, { text: ['Their knight takes it for free.'] }], { open: null });
    expect(quiet.kinds).toEqual(['incident', 'sentence', 'usage', 'done']);
    expect(lastSent(quiet.stream.seen[1])).toContain('look for the better one alone');
    expect(lastSent(quiet.stream.seen[2])).toContain('left out');
    expect(lastSent(quiet.stream.seen[2])).not.toContain('Bc4');
    // what goes wrong may be shown
    expect((await live('why', [{ tools: [{ name: 'show_line', input: { from: 'after', moves: ['Nxe5'] } }] }, { text: ['It is gone.'] }], { open: null })).kinds).toContain('action');
    expect((await live('what should I play instead', [show, { text: ['Your bishop comes out.'] }], { open: null, talk: asked })).kinds).toContain('action');
  });

  it('within one talk it is told once he may hear it, and only once', async () => {
    const stream = scripted([{ text: ['The knight takes it.'] }, { text: ['Take it back and look once more.'] }, { text: ['Bishop to c4.'] }, { text: ['It looks at f7.'] }]);
    const id = { sessionId: 'stop-thread', gameId: undefined, play };
    const at = { ply: 5, i: 1, of: 1, fen: after, open: null } as const;
    const talk: LessonTurn['talk'] = [];
    const next = async (words: string) => {
      const r = await say(words, stream, { ...at, talk: [...talk] }, id);
      talk.push({ who: 'you', text: words }, ...r.said.map((text) => ({ who: 'coach' as const, text })));
      return lastSent(stream.seen.at(-1)!);
    };
    expect(await next('why is that bad')).toContain('What went wrong');
    expect(await next('and what was better?')).toMatch(/first time/);
    expect(await next('come on, what was better')).toContain('The better move: Bc4.');
    expect(await next('why that one')).not.toContain('[The better move]');
    expect(stream.seen.at(-1)!.messages).toHaveLength(7);
  });

  it('when the coach finds no words that may be said, the app says its own', async () => {
    const bad = [{ text: ['Bishop to c4.'] }, { text: ['Play Bc4.'] }, { text: ['The bishop goes to c4.'] }];
    expect((await live('what should I have played', bad, { open: null })).said).toEqual(['Take your move back and look for it yourself first. Ask me once more, and I tell you.']);
  });

  it('his move goes back, or stays, when he says so, and only then', async () => {
    const back = await live('oh no ok give me my knight back', [act({ do: 'takeBack' })], { open: null });
    expect(back.step).toEqual({ do: 'takeBack' });
    expect(lastSent(back.stream.seen[0])).toMatch(/lesson_step with takeBack or keep/);
    expect(lastSent(back.stream.seen[0])).toMatch(/Steps that fit now\] .*takeBack, keep/);
    expect((await live('nah I stay with it', [act({ do: 'keep' })], { open: null })).step).toEqual({ do: 'keep' });
    // also while a question is open
    expect((await live('can we undo that one', [act({ do: 'takeBack' })])).step).toEqual({ do: 'takeBack' });
    // a sigh is no decision
    const sigh = await live('oh no my poor knight', [act({ do: 'takeBack' }), { text: ['Their knight takes it for free.'] }], { open: null });
    expect(sigh.did).toEqual([]);
    expect(sigh.said).toEqual(['Their knight takes it for free.']);
    expect(lastSent(sigh.stream.seen[1])).toContain('theirs to decide');
  });

  it('there is no next moment to go to', async () => {
    const r = await live('ok go on', [act({ do: 'next' }), { text: ['Take it back, or keep it: your call.'] }], { open: null });
    expect(r.did).toEqual([]);
    expect(r.said).toHaveLength(1);
  });
});

describe('the talk he can read later', () => {
  it('holds what was said on the page in between', async () => {
    const r = await say('and now?', [{ text: ['That is what I want you to find.'] }], {}, { said: [{ who: 'coach', text: 'Now find it.' }, { who: 'you', text: 'hm' }] });
    expect(r.s.transcript.map((t) => t.text)).toEqual(['Now find it.', 'hm', 'and now?', 'That is what I want you to find.']);
    expect(r.s.mode).toBe('lesson');
    expect(r.s.gameId).toBe('g');
  });
  it('belongs to the lesson: another page cannot go on with it', async () => {
    await say('hm', [act({ do: 'hint' })], {}, { sessionId: 'lesson-mine' });
    await expect(runChatTurn({ sessionId: 'lesson-mine', message: 'x', mode: 'review' }, () => {}, { stream: scripted([{ text: ['x'] }]), engine, skipCap: true })).rejects.toThrow(/another page/);
  });
});
