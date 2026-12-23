// Made-up talks in a running game, from his words to what the page hears: the first and the second ask, a move he names, a
// move that was played or taken back meanwhile, the bot's turn, the end. No real model here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EngineLine } from '../../src/contracts/types';
import type { CoachEvent, PlayContext } from '../../src/coach/protocol';
import { load, playUci } from '../../src/core/board';
import { runChatTurn, type ChatRequest } from './chat';
import { save, setDataDir } from './data';
import { setAppRoot } from './env';
import type { CoachEngine } from './nodeEngine';
import { FALLBACK_LINE } from './reply';
import { lastSent, scripted, type Scripted, type Step } from './scripted';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4: he has White, and taking the knight is the move to find. */
const GAME = 'e2e4 e7e5 g1f3 b8c6 f1c4 c6d4'.split(' ');
const HERE = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w';
const L = (uci: string, win: number, more: Partial<EngineLine> = {}): EngineLine => ({ uci, san: uci, win, cp: Math.round((win - 50) * 12), pv: [uci], depth: 18, ...more });
const TAKE = [L('f3d4', 78, { cp: 320, pv: ['f3d4', 'a7a6', 'e1g1', 'a6a5'] }), L('e1g1', 55)];
const engine: CoachEngine = {
  analyse: async (fen) => {
    const m = load(fen)?.moves({ verbose: true })[0];
    const lines = fen.startsWith(HERE) ? TAKE : m ? [L(m.from + m.to, 50)] : [];
    return lines.map((l) => ({ ...l, san: playUci(load(fen)!, l.uci)?.san ?? l.uci }));
  },
  close: () => {},
};

let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-play-turn-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
  await save('kv', { id: 'settings', coachStyle: 'gentle' } as never);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
const play = (moves: string[], over: Partial<PlayContext> = {}): PlayContext => ({ startFen: START, moves, playerColor: 'white', level: 5, ...over });
/** One game he talks in. */
function game() {
  const sessionId = `play-turn-${n++}`;
  return async (words: string, steps: Step[] | Scripted, moves = GAME, more: Partial<ChatRequest> = {}, eng = engine) => {
    const stream = Array.isArray(steps) ? scripted(steps) : steps;
    const events: CoachEvent[] = [];
    const s = await runChatTurn({ sessionId, message: words, mode: 'play', play: play(moves), style: 'straight', ...more }, (e) => events.push(e), { stream, engine: eng, skipCap: true });
    const sentences = events.flatMap((e) => (e.type === 'sentence' ? [e] : []));
    return { s, stream, events, sentences, said: sentences.map((e) => e.text), sent: lastSent(stream.seen[0]), all: JSON.stringify(stream.seen[0].messages), incidents: events.flatMap((e) => (e.type === 'incident' ? [e.kind] : [])) };
  };
}
const OK: Step[] = [{ text: ['What does their last move want?'] }];
const BEST = /Nxd4|f3d4|takes on d4/;

describe('what the coach is told', () => {
  it('the game, the bot\'s last move, how he stands, and not the move he looks for', async () => {
    const r = await game()('what does he want?', OK);
    const [p] = r.stream.seen;
    expect(r.sent).toMatch(/\[Tone\] straight/);   // newer than the saved one
    expect(r.sent).toMatch(/\[Game\] The player sits in this game right now, as White, against the bot \(level 5\)/);
    expect(r.sent).toMatch(/\[Board now\][\s\S]*after move 3\.\.\. Nd4/);
    expect(r.sent).toMatch(/The bot's last move: Nd4 \(knight to d4\)/);
    expect(r.sent).toMatch(/How the player stands, as you would say it: .{2}You're clearly winning/);
    expect(r.sent).toMatch(/bishop c1 0/);
    expect(r.sent).toMatch(/still looking for it/);
    expect(r.all).not.toMatch(BEST);
    expect(JSON.stringify(p.system)).toContain('# In a running game');
    expect(p.tools?.map((t) => 'name' in t && t.name)).toContain('what_to_look_at');
    expect(p.tools?.map((t) => 'name' in t && t.name)).not.toContain('show_line');
    expect(r.said).toEqual(['What does their last move want?']);
    expect(r.events.map((e) => e.type)).toEqual(['sentence', 'usage', 'done']);
    expect(r.s.mode).toBe('play');
  });

  it('later only what is new: what was played since, or that nothing was', async () => {
    const say = game();
    await say('hi', OK, GAME.slice(0, 4));
    const r = await say('and now?', OK);
    expect(r.sent).toMatch(/\[Since the player's last message\] Played: 3\.Bc4 Nd4\./);
    expect(r.sent).not.toMatch(/\[Game\]|\[Tone\]/);
    expect((await say('and now?', OK)).sent).toMatch(/Nothing was played/);
    expect((await say('hm', OK, GAME.slice(0, 2))).sent).toMatch(/Taken back: Nf3 Nc6 Bc4 Nd4/);
  });

  it('two sentences; four when he wants it explained', async () => {
    const LONG: Step[] = [{ text: ['One.', 'Two.', 'Three.', 'Four.', 'Five.'] }];
    expect((await game()('what is a pin?', LONG)).said).toHaveLength(2);
    expect((await game()('explain the position to me', LONG)).said).toHaveLength(4);
  });
});

describe('his next move', () => {
  it('asked for once: what to look at, and a sentence that says the move is stopped', async () => {
    const r = await game()('what should I play?', [{ text: ['Take the knight on d4.'] }, { text: ['There is something here.', 'Go through every take.'] }]);
    expect(r.sent).toMatch(/They ask what to play\. Tell them what to look at/);
    expect(r.sent).toMatch(/What to look at: Chance\?/);
    expect(r.sent).not.toMatch(/More than that|knight on f3 does it/);
    expect(JSON.stringify(r.stream.seen[0].messages)).not.toMatch(BEST);
    expect(r.said).toEqual(['There is something here.', 'Go through every take.']);
    expect(r.incidents).toEqual(['withheld_sentence']);
    expect(lastSent(r.stream.seen[1])).toMatch(/nobody has named it yet/);
  });

  it('no other move of his is named either: it could be a bad one', async () => {
    const r = await game()('what should I play?', [{ text: ['Try bishop takes on f7.'] }, { text: ['Look at every take.'] }]);
    expect(r.said).toEqual(['Look at every take.']);
  });

  it('when the coach finds no words, the app says the hint itself', async () => {
    const r = await game()('what should I play?', [{ text: ['Play knight takes on d4.'] }]);
    expect(r.said).toEqual(['There is something here. Go through every check, every take and every attack.']);
    expect(r.incidents.at(-1)).toBe('fallback_line');
    expect((await game()('is it raining?', [{ text: ['Play knight takes on d4.'] }])).said).toEqual([FALLBACK_LINE]);
  });

  it('asked for plainly a second time in the same position: the move and why', async () => {
    const say = game();
    await say('what should I play?', OK);
    const r = await say('no really, what is the best move', [{ text: ['Knight takes on d4 wins a knight.'] }]);
    expect(r.sent).toMatch(/they may hear it now/);
    expect(r.sent).toMatch(/The move: Nxd4 \(knight takes on d4\)\. Why, said to the player: Knight takes on d4 wins a knight\./);
    expect(r.said).toEqual(['Knight takes on d4 wins a knight.']);
    expect(r.sentences[0].draw?.arrows).toEqual([{ from: 'f3', to: 'd4', color: 'green' }]);
    // it stays told
    const again = await say('and why not castle?', [{ text: ['Because the knight on d4 is free.'] }]);
    expect(again.sent).toMatch(/They may hear it: they have asked for it twice/);
    expect(again.said).toEqual(['Because the knight on d4 is free.']);
  });

  it('help is not asking for the move: "just tell me" after it is the first time', async () => {
    const say = game();
    expect((await say('I have no idea', OK)).sent).toMatch(/They want help with it\. /);
    const second = await say('just tell me', OK);
    expect(second.sent).toMatch(/They ask what to play, not for the first time[\s\S]*More than that: It is a take, and the knight on f3 does it/);
    expect(second.all).not.toMatch(BEST);
    expect((await say('come on, tell me', OK)).sent).toMatch(/they may hear it now/);
  });

  it('"tell me" alone, about nothing, is no asking', async () => {
    const say = game();
    await say('tell me', OK);
    expect((await say('what should I play?', OK)).sent).not.toMatch(/may hear it/);
  });

  it('every position counts for itself, and a position that comes back is remembered', async () => {
    const say = game();
    await say('what should I play?', OK, GAME.slice(0, 4));
    expect((await say('what should I play?', OK)).sent).not.toMatch(/may hear it/);
    await say('oh', OK, [...GAME, 'd2d3', 'd4f3']);
    expect((await say('ok so what should I play?', OK)).sent).toMatch(/may hear it now/);
  });

  it('what he asked on the page meanwhile counts, as long as nothing was played', async () => {
    const said = [{ who: 'you', text: 'what should I play?' }, { who: 'coach', text: 'Ask me again in a moment.' }];
    const say = game();
    await say('hi', OK);
    expect((await say('well, what should I play?', OK, GAME, { said })).sent).toMatch(/may hear it now/);
    const other = game();
    await other('hi', OK, GAME.slice(0, 4));
    expect((await other('well, what should I play?', OK, GAME, { said })).sent).not.toMatch(/may hear it/);
  });
});

describe('a move he names that the board will not take', () => {
  /** 1.e4 e5 2.f4 exf4 3.d4 Qe7 4.Ne2 Qxe4: his knight on e2 stands between his king and their queen. */
  const PINNED = 'e2e4 e7e5 f2f4 e5f4 d2d4 d8e7 g1e2 e7e4'.split(' ');
  it('the coach is told, with the reason, before it can say "play it"', async () => {
    const words = 'No: your knight stands between your king and their queen on e4, so it has to stay.';
    const f = await game()('can I just take that pawn, knight takes f4?', [{ text: [words] }], PINNED);
    expect(f.sent).toMatch(/the player speaks of a move that cannot be played now\. Why, said to the player: .{2}Your knight on e2 is pinned: it stands between your king and their queen on e4, so it can't go there\./);
    expect(f.said).toEqual([words]);
    expect(f.incidents).toEqual([]);
    // the other knight can go to c3: nothing is barred
    expect((await game()('what about knight to c3?', [{ text: ['Play it, I tell you at once if it is bad.'] }], PINNED)).sent).not.toMatch(/cannot be played now/);
    const no = await game()('castle?', [{ text: ['Not yet: your bishop on f1 is in the way.'] }], PINNED);
    expect(no.sent).toMatch(/castling short \(O-O\): the player speaks of a move that cannot be played now\. Why, said to the player: .{2}You can't castle short yet: your bishop on f1 is in the way\./);
    expect(no.said).toEqual(['Not yet: your bishop on f1 is in the way.']);
    expect(no.incidents).toEqual([]);
  });
  it('and asked by a tool, it hears the same reason, and may say it', async () => {
    const look: Step = { tools: [{ name: 'evaluate_move', input: { fen: 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', move: 'Qh5' } }] };
    const r = await game()('hmm, and my queen, somewhere on h5 maybe', [look, { text: ['Your queen can\'t get to h5: your own knight on f3 is in the way.'] }]);
    expect(lastSent(r.stream.seen[1])).toMatch(/cannot be played in this position .*your own knight on f3 is in the way/);
    expect(r.said).toEqual(['Your queen can\'t get to h5: your own knight on f3 is in the way.']);
    // it only asked: nobody had to stop him from saying something wrong
    expect(r.incidents).toEqual([]);
  });
});

describe('a move he names himself', () => {
  it('may be talked about, and its arrow does not say whether it is good', async () => {
    const r = await game()('can I take on d4?', [{ text: ['Play knight takes on d4, I tell you at once if it is bad.'] }]);
    expect(r.sent).toMatch(/The player has named Nxd4: about that you may talk/);
    expect(r.said).toHaveLength(1);
    expect(r.sentences[0].draw?.arrows).toEqual([{ from: 'f3', to: 'd4', color: 'blue' }]);
  });
  it('a move that the page has told is no secret any more', async () => {
    const r = await game()('why?', [{ text: ['Because knight takes on d4 wins a piece.'] }], GAME, { said: [{ who: 'coach', text: 'Better was knight takes on d4.' }] });
    expect(r.said).toEqual(['Because knight takes on d4 wins a piece.']);
  });
});

describe('the tools', () => {
  const use = (name: string, input: unknown = {}): Step => ({ tools: [{ name, input }] });
  it('leave out the best moves until he may hear them', async () => {
    const say = game();
    const r = await say('am I better?', [use('evaluate_position'), { text: ['You are clearly better.'] }]);
    expect(lastSent(r.stream.seen[1])).toMatch(/left out: the player is still looking/);
    expect(lastSent(r.stream.seen[1])).not.toMatch(BEST);
    await say('what should I play?', OK);
    await say('tell me', OK);
    const open = await say('am I better now?', [use('evaluate_position'), { text: ['You are clearly better.'] }]);
    expect(lastSent(open.stream.seen[1])).toMatch(/Nxd4/);
  });
  it('a hint for words the code did not understand counts as help', async () => {
    const say = game();
    const r = await say('my head is empty today', [use('what_to_look_at'), { text: ['Look at every take.'] }]);
    expect(lastSent(r.stream.seen[1])).toMatch(/Chance\?/);
    expect(lastSent(r.stream.seen[1])).not.toMatch(BEST);
    expect((await say('hint please', OK)).sent).toMatch(/not for the first time[\s\S]*knight on f3/);
  });
  it('nothing that would interrupt his game', async () => {
    const r = await game()('test me', [use('ask_question', { kind: 'best_move', question: 'What now?' }), { text: ['After the game.'] }]);
    expect(lastSent(r.stream.seen[1])).toMatch(/There is no tool called ask_question/);
    expect(r.events.some((e) => e.type === 'action')).toBe(false);
  });
});

describe('when it is not his turn', () => {
  it('the bot thinks: nobody knows his next move yet, and none is named', async () => {
    const r = await game()('what should I play next?', [{ text: ['Play knight to c3 next.'] }, { text: ['Wait for their move first.'] }], GAME.slice(0, 5));
    expect(r.sent).toMatch(/It is the bot's turn/);
    expect(r.said).toEqual(['Wait for their move first.']);
  });
  it('the game is over: everything may be talked about', async () => {
    const mated = 'f2f3 e7e5 g2g4 d8h4'.split(' ');
    const r = await game()('what was my mistake?', [{ text: ['Pawn to g4 opened the way to your king.'] }], mated);
    expect(r.sent).toMatch(/\[The game is over\] Checkmate: the bot won\./);
    expect(r.said).toHaveLength(1);
  });
});

describe('when something is wrong', () => {
  it('the engine does not answer: the coach still does, and still names no move', async () => {
    const broken: CoachEngine = { analyse: async () => { throw new Error('gone'); }, close: () => {} };
    // a position no other test has looked at
    const moves = ['d2d4', 'd7d5', 'c2c4', 'e7e6'];
    const r = await game()('what should I play?', [{ text: ['Knight to c3 is natural.'] }, { text: ['What does their last move do?'] }], moves, {}, broken);
    expect(r.sent).toMatch(/Their three questions, one after the other/);
    expect(r.said).toEqual(['What does their last move do?']);
  });
  it('an odd game is refused in plain words, and nothing is kept', async () => {
    await expect(game()('hi', OK, ['e2e4', 'e2e4'])).rejects.toThrow('Move 2 of the game is not legal.');
    await expect(game()('hi', OK, GAME, { play: undefined })).rejects.toThrow(/bad start position/);
  });
  it('the talk can be read later, and belongs to this game', async () => {
    const say = game();
    const { s } = await say('and now?', OK, GAME, { said: [{ who: 'coach', text: 'Good move.' }] });
    expect(s.transcript.map((t) => [t.role, t.text])).toEqual([['coach', 'Good move.'], ['owner', 'and now?'], ['coach', 'What does their last move want?']]);
    await expect(runChatTurn({ sessionId: s.id, message: 'x', mode: 'talk' }, () => {}, { stream: scripted(OK), engine, skipCap: true })).rejects.toThrow(/another page/);
  });
});
