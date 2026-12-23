// Builds the puzzle rush pack (public/puzzles/pack.json) from the Lichess puzzle file (public domain).
// The rules live in src/rush/build.ts (tested in src/rush/build.test.ts); this file only reads and writes.
//   PUZZLE_CSV        lichess_db_puzzle.csv or .csv.zst, read as a stream; a file cut off in the middle is fine
//   PUZZLE_OUT        where to write (default public/puzzles/pack.json)
//   PUZZLE_PER_THEME  puzzles per theme, spread over 16 rating bands of 100 (default 1500)
// With no PUZZLE_CSV it only checks the pack that is there (or skips when there is none).
// Run:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/puzzle-pack.audit.ts --silent=false
// (vitest 5 hides what a passing test prints; --silent=false shows the table of themes.)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { badRows, PACK_RULES, PackSelector, parseCsvLine } from '../../src/rush/build';
import { readCsvLines } from '../../src/rush/csvStream';
import { fromPackRow, type PackFile } from '../../src/rush/pack';

const csv = process.env.PUZZLE_CSV;
const out = process.env.PUZZLE_OUT || path.join(process.cwd(), 'public', 'puzzles', 'pack.json');
const perTheme = Number(process.env.PUZZLE_PER_THEME || PACK_RULES.perTheme);

it('builds or checks the puzzle pack', async () => {
  if (!csv) {
    if (!existsSync(out)) {
      console.log(`No PUZZLE_CSV and no pack at ${out}: nothing to check.`);
      return;
    }
    const pack = JSON.parse(readFileSync(out, 'utf8')) as PackFile;
    expect(pack.v).toBe(1);
    const bad = badRows(pack.puzzles);
    const unusable = pack.puzzles.filter((r) => !fromPackRow(r)).map((r) => r[0]);
    console.log(`Checked ${pack.puzzles.length} puzzles in ${out}: ${bad.length} do not replay, ${unusable.length} cannot be used.`);
    expect(bad).toEqual([]);
    expect(unusable).toEqual([]);
    return;
  }
  const sel = new PackSelector(perTheme);
  const read = await readCsvLines(csv, (line) => {
    const p = parseCsvLine(line);
    if (p) sel.add(p);
  });
  if (read.error) console.log(`The file stopped early (${read.error}); keeping the ${read.lines} lines read.`);
  const puzzles = sel.rows();
  // never leave an empty pack behind: a file that could not be read must fail loudly, before anything is written
  expect(puzzles.length, `no puzzle could be read from ${csv}${read.error ? ` (${read.error})` : ''}`).toBeGreaterThan(0);
  const pack: PackFile = { v: 1, source: `lichess puzzles (${path.basename(csv)})`, built: Date.now(), puzzles };
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(pack));
  console.log(`Read ${read.lines} lines, ${sel.seen} puzzles. Dropped: ${sel.dropped.rules} by the rules, ${sel.dropped.full} for full bands, ${sel.dropped.replay} that do not replay.`);
  console.table(sel.table());
  console.log(`Wrote ${puzzles.length} puzzles to ${out}.`);
});
