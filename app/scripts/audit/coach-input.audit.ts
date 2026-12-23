// Prints everything the coach is given before it says a word: the handbook pages for each mode, the player
// file as it is right now, and the tools. Then checks that every part and every number of "How good is each part of my
// game?" reaches the coach, with the same verdict. Costs nothing: no AI call and no engine. It only READS the saved data.
//   AUDIT_DATA  folder with the saved data (default: local-data of this app)
//   AUDIT_OUT   folder for the report (default: the system's temp folder + /chess-audit)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/coach-input.audit.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { myParts } from '../../src/eval/parts';
import { setDataDir } from '../../server/coach/data';
import { PAGES_FOR, loadHandbook } from '../../server/coach/handbook';
import { savedGames } from '../../server/coach/playerData';
import { playerFileText } from '../../server/coach/playerFile';
import { toolDefsFor } from '../../server/coach/toolDefs';

const dataDir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
/** A rough count of the units the AI is billed in (about four letters each). */
const tokens = (s: string) => Math.round(s.length / 4);

describe('what the coach is given', () => {
  it('lists the standing instructions, the player file and the tools, and every part of the game reaches the coach', async () => {
    setDataDir(dataDir);
    const out: string[] = [];
    const file = await playerFileText();

    out.push('=== 1. Standing instructions (the handbook), by page ===');
    for (const mode of ['talk', 'lesson', 'review', 'position', 'play'] as const) {
      const text = loadHandbook(PAGES_FOR[mode]);
      out.push(`${mode}: pages ${PAGES_FOR[mode].join(', ')} | ${words(text)} words | about ${tokens(text)} tokens`);
      out.push(`   tools (${toolDefsFor(mode).length}): ${toolDefsFor(mode).map((t) => t.name).join(', ')}`);
    }

    out.push('', '=== 2. The player file, exactly as the coach gets it now ===');
    out.push(`${file.length} characters | about ${tokens(file)} tokens`, file);

    // every part of their game and every number behind it, with its verdict, must be in the player file
    const { games, analyses, book, now } = await savedGames();
    const report = myParts(games, analyses, now, book);
    const parts = [...report.well, ...report.rest];
    const lines = file.split('\n');
    const WORD = { well: 'Strong', work: 'Needs work' } as Record<string, string>;
    const missing: string[] = [];
    for (const p of parts) {
      const word = WORD[p.state];
      if (!lines.some((l) => (word ? l.startsWith(`${word}: `) : true) && l.includes(p.name))) missing.push(`${p.name}: not in the player file${word ? ` as "${word}"` : ''}`);
    }
    // the long list of numbers stands last, and is left out when the file would get too long: a tool has them too
    const listed = lines.some((l) => l.startsWith('## Every number'));
    const numbers = parts.flatMap((p) => [p.main, ...p.more]);
    if (listed) {
      for (const p of parts) {
        const line = lines.find((l) => l.startsWith(`- ${p.name}: `)) ?? '';
        for (const n of [p.main, ...p.more]) {
          const said = line.split('; ').find((x) => x.includes(n.what));
          if (!said) missing.push(`${n.what}: not in the player file`);
          else if (WORD[n.state] && !said.includes(WORD[n.state])) missing.push(`${n.what}: the verdict differs (${said.trim()})`);
        }
      }
    }
    out.push('', '=== 3. Every part of the game on the Progress page, in the player file ===');
    out.push(`${parts.length} parts, ${numbers.length} numbers${listed ? '' : ' (left out this time, the file would be too long)'}; compared with others: ${report.compared}; missing or different: ${missing.length}`, ...missing);

    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'coach-input.txt'), out.join('\n'));
    // the app's own words only: an old note or an old talk may say it
    const ours = file.split(/^## /m).filter((x) => !/^(Your notes|Lessons and talks)/.test(x)).join('');
    expect(ours.toLowerCase()).not.toContain('loose');
    expect(missing).toEqual([]);
  });
});
