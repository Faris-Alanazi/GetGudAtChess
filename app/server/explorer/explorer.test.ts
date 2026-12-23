// The worldwide move numbers: what is asked of Lichess, what is kept, and every way it can go wrong.
// No network: a stand-in answers. Keys and kept answers go to a scratch folder.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setDataDir } from '../coach/data';
import { forgetKeys } from '../coach/env';
import { WORLD_QUERY, answerOf, positionKey, setWorldFetch, validFen, worldFor } from './explorer';

// a made-up Lichess token, built from parts so secret scanners do not take it for a real one
const FAKE_L = 'lip' + '_' + 'testtesttesttest1234';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const LICHESS = {
  white: 600, draws: 50, black: 350,
  moves: [
    { uci: 'c7c6', san: 'c6', white: 60, draws: 5, black: 35, averageRating: 1500 },
    { uci: 'e7e5', san: 'e5', white: 300, draws: 20, black: 180, averageRating: 1500 },
    { uci: 'x', san: '', white: 1, draws: 0, black: 0 },
  ],
  opening: { eco: 'B00', name: "King's Pawn Game" },
};

let dir = '';
let keysFile = '';
const oldEnv = process.env.CHESS_COACH_ENV_FILE;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'world-'));
  keysFile = path.join(dir, 'keys.env');
  setDataDir(path.join(dir, 'data'));
});
afterAll(() => {
  setDataDir(null);
  setWorldFetch(null);
  process.env.CHESS_COACH_ENV_FILE = oldEnv;
  forgetKeys();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  rmSync(path.join(dir, 'data'), { recursive: true, force: true });
  process.env.CHESS_COACH_ENV_FILE = keysFile;
  writeFileSync(keysFile, `LICHESS_TOKEN=${FAKE_L}\n`);
  forgetKeys();
});

describe('worldwide move numbers', () => {
  it('reads Lichess: whole games, moves most played first, broken rows left out', () => {
    const a = answerOf(LICHESS);
    expect(a).toMatchObject({ status: 'ok', games: 1000, white: 600, draws: 50, black: 350, opening: { eco: 'B00' } });
    expect(a.moves.map((m) => [m.san, m.games])).toEqual([['e5', 500], ['c6', 100]]);
    expect(answerOf({}).games).toBe(0);
  });

  it('writes castling the way the boards do (the king to g1 or c1, not onto its rook)', () => {
    const row = (uci: string, san: string) => ({ uci, san, white: 1, draws: 0, black: 0 });
    const a = answerOf({ white: 4, draws: 0, black: 0, moves: [row('e1h1', 'O-O'), row('e8a8', 'O-O-O+'), row('e1g1', 'O-O'), row('h1h8', 'Rxh8')] });
    expect(a.moves.map((m) => m.uci)).toEqual(['e1g1', 'e8c8', 'e1g1', 'h1h8']);
  });

  it('asks once, with the key and the filter, and keeps the answer for next time', async () => {
    const asked: { url: string; auth: string }[] = [];
    setWorldFetch(async (url, init) => {
      asked.push({ url, auth: String((init.headers as Record<string, string>).Authorization) });
      return new Response(JSON.stringify(LICHESS), { status: 200 });
    });
    const a = await worldFor(AFTER_E4);
    expect(a.status).toBe('ok');
    expect(a.moves[0].san).toBe('e5');
    expect(asked).toHaveLength(1);
    expect(asked[0].auth).toBe(`Bearer ${FAKE_L}`);
    const q = new URL(asked[0].url).searchParams;
    expect(q.get('ratings')).toBe(WORLD_QUERY.ratings);
    expect(q.get('speeds')).toBe('blitz,rapid');
    expect(q.get('fen')).toBe(`${positionKey(AFTER_E4)} 0 1`);
    // the same position (another move number) is answered from the kept copy
    await worldFor(AFTER_E4.replace(' 0 1', ' 3 7'));
    expect(asked).toHaveLength(1);
  });

  it('asks nothing without a key', async () => {
    writeFileSync(keysFile, '');
    forgetKeys();
    let called = false;
    setWorldFetch(async () => { called = true; return new Response('{}'); });
    expect((await worldFor(AFTER_E4)).status).toBe('no-key');
    expect(called).toBe(false);
  });

  it('says when Lichess refuses the key, is unreachable, or asks for a pause, and keeps none of it', async () => {
    setWorldFetch(async () => new Response('', { status: 401 }));
    expect((await worldFor(AFTER_E4)).status).toBe('refused');
    setWorldFetch(async () => { throw new Error('no network'); });
    expect((await worldFor(AFTER_E4)).status).toBe('offline');
    let calls = 0;
    setWorldFetch(async () => { calls++; return new Response('', { status: 429 }); });
    expect((await worldFor(AFTER_E4)).status).toBe('busy');
    // during the minute's pause nothing more is asked
    expect((await worldFor('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1')).status).toBe('busy');
    expect(calls).toBe(1);
  });

  it('takes only a real position', () => {
    expect(validFen(AFTER_E4)).toBe(true);
    expect(validFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3')).toBe(true);
    expect(validFen('hello')).toBe(false);
    expect(validFen(`${AFTER_E4}&x=1`)).toBe(false);
  });
});
