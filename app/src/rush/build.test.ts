import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { badRows, bandOf, bandQuota, keepsRules, PackSelector, parseCsvLine, primaryTheme, replays } from './build';
import { readCsvLines } from './csvStream';
import { fromPackRow } from './pack';

const HEADER = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags';
const MATE_FEN = '6k1/6pp/8/8/8/8/8/RR4K1 b - - 0 1';
const PROMO_FEN = '8/1P6/8/8/8/8/k7/7K b - - 0 1';
const line = (id: string, fen: string, moves: string, rating: number, themes: string, dev = 75, pop = 90, plays = 500) =>
  `${id},${fen},${moves},${rating},${dev},${pop},${plays},${themes},https://lichess.org/x,`;

/** 30 rows: good ones and one for every rule that drops a row. */
function sampleLines(): string[] {
  const out: string[] = [HEADER];
  for (let i = 0; i < 10; i++) out.push(line(`m${i}`, MATE_FEN, 'g8h8 a1a8', 450 + i * 150, 'mateIn1 backRankMate short'));
  for (let i = 0; i < 8; i++) out.push(line(`p${i}`, PROMO_FEN, 'a2a3 b7b8q', 500 + i * 10, 'promotion advancedPawn endgame'));
  out.push(line('lowRating', MATE_FEN, 'g8h8 a1a8', 399, 'mateIn1'));
  out.push(line('highRating', MATE_FEN, 'g8h8 a1a8', 2001, 'mateIn1'));
  out.push(line('unsure', MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1', 101));
  out.push(line('unpopular', MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1', 75, 79));
  out.push(line('fewPlays', MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1', 75, 90, 199));
  out.push(line('long', MATE_FEN, 'g8h8 a1a8 h8g8 a8a7 g8f8 a7a8 f8e7', 900, 'fork'));
  out.push(line('noTheme', MATE_FEN, 'g8h8 a1a8', 900, 'crushing short'));
  out.push(line('illegal', MATE_FEN, 'g8h8 a1a9', 900, 'fork'));
  out.push(line('notMate', MATE_FEN, 'g8h8 a1a7', 900, 'mateIn1'));
  out.push(line('defence', MATE_FEN, 'g8h8 a1a7', 900, 'fork defensiveMove'));
  out.push('m99,' + MATE_FEN + ',g8h8');   // a line cut short
  out.push('');
  return out;
}

describe('pack builder', () => {
  it('reads a line, and skips the header and broken lines', () => {
    expect(parseCsvLine(HEADER)).toBeNull();
    expect(parseCsvLine('')).toBeNull();
    expect(parseCsvLine('m99,' + MATE_FEN + ',g8h8')).toBeNull();
    expect(parseCsvLine(line('a', MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1 short'))).toEqual({
      id: 'a', fen: MATE_FEN, moves: ['g8h8', 'a1a8'], rating: 900, deviation: 75, popularity: 90, plays: 500, themes: 'mateIn1 short',
    });
  });

  it('files a puzzle under its first theme in the agreed order', () => {
    expect(primaryTheme('fork defensiveMove')).toBe('defence');
    expect(primaryTheme('mateIn2 fork')).toBe('fork');
    expect(primaryTheme('endgame promotion')).toBe('promotion');
    expect(primaryTheme('crushing')).toBeNull();
  });

  it('spreads the quota over 16 bands of 100', () => {
    expect(bandOf(400)).toBe(0);
    expect(bandOf(1999)).toBe(15);
    expect(bandOf(2000)).toBe(15);
    expect(Array.from({ length: 16 }, (_, b) => bandQuota(1500, b)).reduce((a, b) => a + b, 0)).toBe(1500);
    expect(bandQuota(20, 3)).toBe(2);
    expect(bandQuota(20, 4)).toBe(1);
  });

  it('replays every puzzle and checks that mates are mates', () => {
    expect(replays(MATE_FEN, ['g8h8', 'a1a8'], 'mateIn1')).toBe(true);
    expect(replays(MATE_FEN, ['g8h8', 'a1a7'], 'mateIn1')).toBe(false);
    expect(replays(MATE_FEN, ['g8h8', 'a1a7'], 'fork')).toBe(true);
    expect(replays(MATE_FEN, ['g8h8', 'a1a9'], 'fork')).toBe(false);
    expect(badRows([['ok', MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1'], ['bad', MATE_FEN, 'g8h8 a1a7', 900, 'mateIn1']])).toEqual(['bad']);
  });

  it('keeps the right rows of a 30 row sample file, read as a stream', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'rush-pack-'));
    const file = path.join(dir, 'sample.csv');
    const lines = sampleLines();
    expect(lines).toHaveLength(31);
    writeFileSync(file, lines.join('\n'));
    const sel = new PackSelector(32);   // 2 per band
    const res = await readCsvLines(file, (l) => {
      const p = parseCsvLine(l);
      if (p) sel.add(p);
    });
    expect(res.error).toBeUndefined();
    const ids = sel.rows().map((r) => r[0]);
    // mates: ratings 450..1800 in steps of 150, each in a band of its own: all kept
    expect(ids.filter((id) => id.startsWith('m'))).toHaveLength(10);
    // promotions: all in band 1, quota 2 there
    expect(ids.filter((id) => id.startsWith('p'))).toEqual(['p0', 'p1']);
    expect(ids).toContain('defence');
    for (const bad of ['lowRating', 'highRating', 'unsure', 'unpopular', 'fewPlays', 'long', 'noTheme', 'illegal', 'notMate']) expect(ids).not.toContain(bad);
    expect(sel.dropped).toEqual({ rules: 7, full: 6, replay: 2 });
    expect(sel.table().find((t) => t.theme === 'backRank')!.count).toBe(10);
    // every kept row becomes a puzzle
    for (const r of sel.rows()) expect(fromPackRow(r)).not.toBeNull();
    // keepsRules on its own
    expect(keepsRules(parseCsvLine(lines[1])!)).toBe(true);
  });

  it('keeps what was read from a .zst file cut off in the middle', async () => {
    const zstd = (zlib as unknown as { zstdCompressSync?: (b: Buffer) => Buffer }).zstdCompressSync;
    if (!zstd) return;   // older Node: nothing to test
    const dir = mkdtempSync(path.join(os.tmpdir(), 'rush-pack-'));
    const body = Buffer.from(Array.from({ length: 4000 }, (_, i) => line(`z${i}`, MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1')).join('\n'));
    const whole = zstd(body);
    const full = path.join(dir, 'full.csv.zst');
    writeFileSync(full, whole);
    let n = 0;
    expect((await readCsvLines(full, () => n++)).lines).toBe(4000);
    const cut = path.join(dir, 'cut.csv.zst');
    writeFileSync(cut, whole.subarray(0, Math.floor(whole.length / 2)));
    const seen: string[] = [];
    const res = await readCsvLines(cut, (l) => seen.push(l));
    expect(res.lines).toBeLessThan(4000);
    // every line handed over before the cut is whole or is dropped by the parser
    const parsed = seen.map(parseCsvLine).filter(Boolean);
    expect(parsed.length).toBeGreaterThanOrEqual(seen.length - 1);
  });

  it('reads a pzstd file (the Lichess database format) block by block, whole or cut off', async () => {
    const zstd = (zlib as unknown as { zstdCompressSync?: (b: Buffer) => Buffer }).zstdCompressSync;
    if (!zstd) return;   // older Node: nothing to test
    const dir = mkdtempSync(path.join(os.tmpdir(), 'rush-pack-'));
    const rows = Array.from({ length: 900 }, (_, i) => line(`b${i}`, MATE_FEN, 'g8h8 a1a8', 900, 'mateIn1'));
    const body = Buffer.from(rows.join('\n'));
    // three blocks, cut in the middle of a line, each with its 12-byte header (magic, 4, size of the block)
    const cuts = [0, Math.floor(body.length / 3) + 7, Math.floor((2 * body.length) / 3) + 11, body.length];
    const blocks = [0, 1, 2].map((k) => {
      const frame = zstd(body.subarray(cuts[k], cuts[k + 1]));
      const head = Buffer.alloc(12);
      head.writeUInt32LE(0x184d2a50, 0);
      head.writeUInt32LE(4, 4);
      head.writeUInt32LE(frame.length, 8);
      return Buffer.concat([head, frame]);
    });
    const full = path.join(dir, 'blocks.csv.zst');
    writeFileSync(full, Buffer.concat(blocks));
    const all: string[] = [];
    const whole = await readCsvLines(full, (l) => all.push(l));
    expect(whole).toEqual({ lines: 900 });
    expect(all).toEqual(rows);   // lines that straddle two blocks come out whole

    // cut off inside the third block: the first two blocks are kept, the half line at their end is not handed over
    const cut = path.join(dir, 'blocks-cut.csv.zst');
    writeFileSync(cut, Buffer.concat([blocks[0], blocks[1], blocks[2].subarray(0, 20)]));
    const some: string[] = [];
    const res = await readCsvLines(cut, (l) => some.push(l));
    expect(res.error).toBeTruthy();
    expect(res.lines).toBe(some.length);
    expect(some.length).toBeGreaterThan(500);
    expect(some.length).toBeLessThan(900);
    expect(some).toEqual(rows.slice(0, some.length));
  });

  it('reports the reason when a .zst file cannot be read at all', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'rush-pack-'));
    const bad = path.join(dir, 'bad.csv.zst');
    writeFileSync(bad, Buffer.from('this is not a packed file, just words, long enough to be read'));
    const res = await readCsvLines(bad, () => {});
    expect(res.lines).toBe(0);
    expect(res.error).toBeTruthy();
  });
});
