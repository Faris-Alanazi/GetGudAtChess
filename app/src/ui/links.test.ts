// Guard: no page links to an address from before the pages were grouped into four (Train, My games, Progress,
// Settings), nor to a practice page that became a session of the Train page. Old addresses still lead somewhere
// (src/ui/nav.ts sends them on), but the app's own links must point straight at the new ones. Only strings that START
// with an old address count: '/api/coach/...' is fine.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const src = path.join(root, 'src');
const NAV_FILE = 'ui/nav.ts';

/** Every .ts / .tsx file under src that is not a test, as [path from src with forward slashes, text]. */
function sources(): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push([path.relative(src, p).replace(/\\/g, '/'), readFileSync(p, 'utf8')]);
    }
  };
  walk(src);
  return out.filter(([file]) => file !== NAV_FILE);
}

/** A quote, then an old address: /simple, /plan, /evaluation, /bookmarks, the Coach tab of My games, /train/mistakes, /train/vision (alone, or
 *  followed by ? or /), /train? and /train alone, and the old way to aim Puzzle rush. */
const OLD = [
  /(['"`])\/(simple|plan|evaluation|bookmarks)(?=['"`?/]|\$\{)/,
  /(['"`])\/games\?tab=coach/,
  /(['"`])\/train(?=\?|['"`])/,
  /(['"`])\/train\/(mistakes|vision)(?=['"`?/]|\$\{)/,
  /(['"`])\/train\/rush\?focus=/,
];

function oldLinks(): string[] {
  const hits: string[] = [];
  for (const [file, text] of sources()) {
    text.split('\n').forEach((line, i) => {
      if (OLD.some((re) => re.test(line))) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  return hits;
}

describe('in-app links', () => {
  it('the guard finds an old address when there is one', () => {
    const bad = ["'/simple'", '"/plan"', '`/evaluation/week/${id}`', "'/games?tab=coach'", "'/bookmarks'", "'/train?tab=vision'", '"/train"',
      '`/train/rush?focus=${spot}`', '"/train/mistakes"', "'/train/vision'"];
    for (const s of bad) expect(OLD.some((re) => re.test(s)), s).toBe(true);
    const fine = ["'/api/coach/status'", "'/train/puzzles'", "'/train/rush'", "'/train/rush?aim=x'", "'/progress'", "'/games?tab=bookmarks'", "'/coach'", "'../coach/protocol'"];
    for (const s of fine) expect(OLD.some((re) => re.test(s)), s).toBe(false);
  });

  it('no page links to an old address', () => {
    expect(oldLinks()).toEqual([]);
  });
});
