// The summary that closes a talk: always the small model, and never in the way when it goes wrong. Made-up replies only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameRecord } from '../../src/contracts/types';
import { COL, readAll, save, setDataDir, spentToday } from './data';
import { setAppRoot } from './env';
import { scripted } from './scripted';
import { addLine, loadSession, newSession } from './session';
import { endSession } from './summaries';

const game = {
  id: 'closed-game', source: 'app', pgn: '1. e4 e5 2. Nf3 Nc6 *', playedAt: 1, timeControl: '600+0', baseSeconds: 600, incrementSeconds: 0,
  speed: 'rapid', rated: false, playerColor: 'white', playerName: 'Me', opponentName: 'Bot', result: 'loss', termination: 'other', plyCount: 4,
} as GameRecord;
let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-summary-test-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
  await save('games', game);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

function talk(id: string, gameId?: string) {
  const s = newSession(id, gameId, 'claude-opus-5-6');
  addLine(s, { role: 'owner', text: 'Why did I lose?' });
  addLine(s, { role: 'coach', text: 'One move decided it.', ply: 3 });
  return s;
}
const written = (summary: string, notes: unknown[] = []) => ({ text: [JSON.stringify({ summary, notes })] });

describe('the summary at the end of a talk', () => {
  it('is written by the small model, whatever model he talked with, and is kept with the talk', async () => {
    const s = talk('closing-1');
    s.allowedSans.push('Nf3'); // the move was talked about
    const stream = scripted([written('You asked about one loss. Come back to Nf3.')]);
    const r = await endSession(s.id, stream);
    expect(r).toMatchObject({ summary: 'You asked about one loss. Come back to knight to f3.', notes: 0 });
    expect(stream.seen[0]).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } } });
    expect(JSON.stringify(stream.seen[0].messages)).toContain('Player: Why did I lose?');
    expect(await loadSession(s.id)).toMatchObject({ ended: true, summary: r.summary });
    expect(await spentToday()).toBeGreaterThan(0);
  });

  it('keeps a note only when it points at a move of a saved game', async () => {
    const s = talk('closing-2', game.id);
    const note = (ply: number, text = 'He moves before he looks.') => ({ game_id: game.id, ply, topic: 'Looking first', text });
    const r = await endSession(s.id, scripted([written('Fine.', [note(3), note(99), note(1, 'He should have played Qh5.')])]));
    expect(r.notes).toBe(1);
    expect((await readAll<{ gameId: string; ply: number }>(COL.notes)).map((n) => [n.gameId, n.ply])).toEqual([[game.id, 3]]);
  });

  it('says nothing false in it: whose piece it is, and moves nobody talked about', async () => {
    const s = talk('closing-8', game.id);
    const note = (text: string) => ({ game_id: game.id, ply: 3, topic: 'Safe?', text });
    const r = await endSession(s.id, scripted([written('You asked why you lost. Your knight on c6 was the reason. Their rook takes on a9. Come back to your knight on f3.',
      [note('Your knight on c6 hangs.'), note('Their knight on c6 looks at e5.')])]));
    expect(r).toMatchObject({ summary: 'You asked why you lost. Come back to your knight on f3.', notes: 1 });
    expect((await readAll<{ sessionId: string; text: string }>(COL.notes)).filter((n) => n.sessionId === s.id).map((n) => n.text)).toEqual(['Their knight on c6 looks at e5.']);
  });

  it('may repeat a move he named himself', async () => {
    const s = talk('closing-9');
    addLine(s, { role: 'owner', text: 'What about Qh5?' });
    expect((await endSession(s.id, scripted([written('You asked about Qh5.')]))).summary).toBe('You asked about queen to h5.');
  });

  it('asks once more when the reply does not keep to its form, and closes without a summary when that fails too', async () => {
    const broken = { text: ['{"summary": "half'], stop: 'schema_enforcement_failed' };
    const second = scripted([broken, written('All is well.')]);
    expect((await endSession(talk('closing-3').id, second)).summary).toBe('All is well.');
    expect(second.calls).toBe(2);
    for (const [id, step] of [['closing-4', broken], ['closing-5', { content: [], stop: 'refusal' }], ['closing-6', { text: ['no json at all'] }]] as const) {
      expect(await endSession(talk(id).id, scripted([step]))).toMatchObject({ summary: '', notes: 0 });
      expect(await loadSession(id)).toMatchObject({ ended: true });
    }
  });

  it('asks nothing for a talk without a word', async () => {
    const s = newSession('closing-7', undefined, 'x');
    const stream = scripted([written('x')]);
    expect(await endSession(s.id, stream)).toEqual({ summary: '', notes: 0, costUsd: 0 });
    expect(stream.calls).toBe(0);
  });
});
