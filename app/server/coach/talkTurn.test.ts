// One message of an open talk about his chess: what the coach is told beside his words, what comes back to the page, and what the
// talk remembers for the next message. Made-up games and made-up replies only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_MESSAGE, type CoachEvent } from '../../src/coach/protocol';
import { requestOf, runChatTurn } from './chat';
import { forgetCache, readAll, save, setDataDir } from './data';
import { setAppRoot } from './env';
import { madeUpChances, madeUpGame } from './madeUp';
import type { CoachEngine } from './nodeEngine';
import { lastSent, scripted, type Step } from './scripted';

const DAY = 86_400_000;
const FORK = { spot: 'safe.fork' as const, best: 'Nxd4', refutation: ['d8g5'] };
const lost = madeUpGame({ id: 'lost-1', plyCount: 60, opponentName: 'Rook', playedAt: Date.now() - DAY });
const engine: CoachEngine = { analyse: async () => [], close: () => {} };

let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-talk-turn-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
  await save('games', lost);
  await save('analyses', madeUpChances(lost, [52, 52, 55, 60], 20, { 3: FORK }));
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
function open(steps: Step[]) {
  const stream = scripted(steps);
  const sessionId = `talk-turn-${n++}`;
  const say = async (message: string, more: Record<string, unknown> = {}) => {
    const events: CoachEvent[] = [];
    const s = await runChatTurn(requestOf(sessionId, { mode: 'talk', message, ...more }), (e) => events.push(e), { stream, engine, skipCap: true });
    return {
      s, events, sent: () => JSON.stringify(stream.seen.at(-1)!.messages.at(-1)),
      said: events.flatMap((e) => (e.type === 'sentence' ? [e.text] : [])),
      incidents: events.flatMap((e) => (e.type === 'incident' ? [e.reason] : [])),
      errors: events.flatMap((e) => (e.type === 'error' ? [e.message] : [])),
    };
  };
  return { stream, say };
}
const textsOf = (m: { content?: unknown }): string[] => (m.content as { text?: string }[]).map((p) => p.text ?? '');

describe('what the coach is told', () => {
  it('its pages, the player file, the tools of a talk, the day, and his words last', async () => {
    const { stream, say } = open([{ text: ['Your clock.'] }]);
    const r = await say('why do i keep losing man');
    const p = stream.seen[0];
    const system = JSON.stringify(p.system);
    for (const x of ['# Who you are', '# An open talk', '# The player file']) expect(system).toContain(x);
    expect(p.tools!.map((t) => (t as { name: string }).name)).toEqual(expect.arrayContaining(['find_games', 'show_position', 'get_evaluation']));
    const parts = textsOf(p.messages[0]);
    expect(parts[0]).toMatch(/^\[Now\] (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, \d{4}-\d{2}-\d{2}, \d{2}:\d{2}\.$/);
    expect(parts[1]).toMatch(/^\[Tone\] straight/);
    expect(parts).toHaveLength(3);
    expect(parts.at(-1)).toBe('why do i keep losing man');
    expect(r.said).toEqual(['Your clock.']);
    expect(r.events.map((e) => e.type)).toEqual(['sentence', 'usage', 'done']);
    expect(r.s).toMatchObject({ mode: 'talk', transcript: [{ role: 'owner', text: 'why do i keep losing man' }, { role: 'coach', text: 'Your clock.' }] });
    expect(r.s.gameId).toBeUndefined();
  });

  it('a talk is only ever added to: what was sent once is sent again word for word', async () => {
    const { stream, say } = open([{ text: ['One.'] }]);
    await say('first');
    await say('second');
    expect(stream.seen[1].system).toEqual(stream.seen[0].system);
    expect(stream.seen[1].tools).toEqual(stream.seen[0].tools);
    expect(stream.seen[1].messages.slice(0, 1)).toEqual(stream.seen[0].messages);
    expect(stream.seen[1].messages).toHaveLength(3);
  });

  it('what the page has said by itself comes before his words, and stands in the talk', async () => {
    const { stream, say } = open([{ text: ['Yes.'] }]);
    const { s } = await say('and what about rapid', { said: [{ who: 'you', text: 'Am I getting better?' }, { who: 'coach', text: 'Not clearly.' }] });
    const parts = textsOf(stream.seen[0].messages[0]).slice(2);
    expect(parts[0]).toMatch(/^\[Said on the page before this\]/);
    expect(parts[0]).toContain('Not clearly.');
    expect(parts[1]).toBe('and what about rapid');
    expect(s.transcript.map((l) => [l.role, l.text])).toEqual([['owner', 'Am I getting better?'], ['coach', 'Not clearly.'], ['owner', 'and what about rapid'], ['coach', 'Yes.']]);
  });

  it('the tone he chose is told when the talk begins, and again only when he has changed it', async () => {
    const { stream, say } = open([{ text: ['Fine.'] }]);
    await say('hi');
    await say('hi again');
    expect(lastSent(stream.seen[1])).not.toContain('[Tone]');
    await save('kv', { id: 'settings', coachStyle: 'roast' });
    await say('and now');
    expect(lastSent(stream.seen[2])).toContain('[Tone] roast');
    await say('ok');
    expect(lastSent(stream.seen[3])).not.toContain('[Tone]');
    await save('kv', { id: 'settings' });
  });

  it('games he played since his last message are told once', async () => {
    const { stream, say } = open([{ text: ['Fine.'] }]);
    await say('hi');
    const played = madeUpGame({ id: 'new-1', opponentName: 'Knight', result: 'win', playedAt: Date.now() });
    await save('games', played);
    forgetCache();
    await say('just won one');
    const told = lastSent(stream.seen[1]);
    expect(told).toContain('[New games]');
    expect(told).toContain('new-1');
    expect(told).toContain('Knight');
    expect(told).toContain('get_player_file');
    await say('see?');
    expect(lastSent(stream.seen[2])).not.toContain('[New games]');
  });

  it('more words than anyone says are cut, and nothing said is still an answer', async () => {
    const { stream, say } = open([{ text: ['Fine.'] }]);
    await say('x'.repeat(5000));
    expect(textsOf(stream.seen[0].messages[0]).at(-1)).toHaveLength(MAX_MESSAGE);
    await say('   ');
    expect(textsOf(stream.seen[1].messages.at(-1)!).at(-1)).toBe('Go on.');
  });
});

describe('"Tell me more" about his evaluation', () => {
  const six = { text: ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.', 'Seven.', 'Eight.'] };

  it('brings the numbers of the page and moments of his own games, and room for six sentences', async () => {
    const { stream, say } = open([six]);
    const { said, s } = await say('Tell me more', { explain: 'all', said: [{ who: 'coach', text: 'You lose because of one big mistake.' }] });
    const parts = textsOf(stream.seen[0].messages[0]).slice(2);
    expect(parts).toHaveLength(3);
    expect(parts[1]).toMatch(/^\[Explain the evaluation\]/);
    expect(parts[1]).toMatch(/do not say it again/);
    expect(parts[1]).toContain('games_analysed');
    expect(parts[1]).toContain('lost-1');
    expect(said).toEqual(['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.']);
    // the moves of the example may be named, and it is known that he was White there
    expect(s.allowedSans).toEqual(expect.arrayContaining(['Nxe5', 'Nxd4']));
  });

  it('when nothing was explained yet, the coach begins at the beginning', async () => {
    const { stream, say } = open([six]);
    await say('Explain my evaluation', { explain: 'rapid' });
    const told = lastSent(stream.seen[0]);
    expect(told).toContain('Nothing was explained yet');
    expect(told).toContain('rapid games');
  });

  it('any other speed is no evaluation, and a question of his own has four sentences', async () => {
    const { stream, say } = open([six]);
    const { said } = await say('and in bullet?', { explain: 'bullet' });
    expect(lastSent(stream.seen[0])).not.toContain('[Explain the evaluation]');
    expect(said).toHaveLength(4);
  });
});

describe('what comes back', () => {
  it('a position beside the words: the sentence about it is read and drawn on it, and the game stays open for his next message', async () => {
    const { stream, say } = open([
      { tools: [{ name: 'find_mistakes', input: { decided_the_game: true } }] },
      { tools: [{ name: 'show_position', input: { game_id: 'lost-1', ply: 7, when: 'before', title: 'Your game against Rook' } }] },
      { text: ['Here your knight takes on e5.', 'Knight takes on d4 was better.'] },
      { tools: [{ name: 'get_move_details', input: { ply: 7 } }] },
      { text: ['Their queen comes to g5.'] },
    ]);
    const a = await say('show me a game i lost');
    expect(a.incidents).toEqual([]);
    const at = a.events.findIndex((e) => e.type === 'action');
    expect(a.events[at]).toMatchObject({ action: { type: 'position', color: 'white', gameId: 'lost-1', ply: 6, title: 'Your game against Rook' } });
    const fen = (a.events[at] as unknown as { action: { fen: string } }).action.fen;
    const lines = a.events.flatMap((e) => (e.type === 'sentence' ? [e] : []));
    expect(a.events.indexOf(lines[0])).toBeGreaterThan(at);
    // his mistake in red, the better move in green
    expect(lines[0].draw).toMatchObject({ fens: [fen], arrows: [{ from: 'f3', to: 'e5', color: 'red' }] });
    expect(lines[1].draw).toMatchObject({ arrows: [{ from: 'f3', to: 'd4', color: 'green' }] });

    const b = await say('why is that bad');
    expect(b.incidents).toEqual([]);
    expect(b.said).toEqual(['Their queen comes to g5.']);
    const tool = stream.seen.at(-1)!.messages.at(-1)!;
    expect(JSON.stringify(tool)).toContain('punishing_line_after_his_move');
  });

  it('a move that stands in no fact is stopped, and he hears it in other words', async () => {
    const { say } = open([{ text: ['Your queen belongs on h4, so play Qh4.'] }, { text: ['Bring your pieces out first.'] }]);
    const r = await say('what should i do in the opening');
    expect(r.said).toEqual(['Bring your pieces out first.']);
    expect(r.incidents).toHaveLength(1);
  });

  it('a tool that is not on the list is not run', async () => {
    const { stream, say } = open([{ tools: [{ name: 'save_drill', input: { ply: 7 } }] }, { text: ['I cannot save that here.'] }]);
    const r = await say('save this for me');
    expect(r.said).toEqual(['I cannot save that here.']);
    expect(lastSent(stream.seen[1])).toMatch(/There is no tool called save_drill in this talk/);
    expect(await readAll('drills')).toEqual([]);
  });

  it('when the line breaks he is told in plain words, and the talk goes on afterwards', async () => {
    const { say } = open([{ fail: new Error('no way out') }, { text: ['Here I am.'] }]);
    const a = await say('hello?');
    expect(a.errors).toEqual(['no way out']);
    expect(a.events.at(-1)?.type).toBe('done');
    const b = await say('hello?');
    expect(b.said).toEqual(['Here I am.']);
    // sent again, his words stand there once
    expect(b.s.transcript.map((l) => l.text)).toEqual(['hello?', 'Here I am.']);
  });

  it('a talk about a game does not go on here', async () => {
    const { say } = open([{ text: ['Fine.'] }]);
    await say('hi');
    await expect(say('hi', { mode: 'review' })).rejects.toThrow(/belongs to another page/);
  });
});
