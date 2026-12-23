// The routine "Before every move" across the whole app: three questions, with "Safe?" inside every step.
// - no "safe" question comes out of any function: Safe? is part of every step, never a step of its own;
// - every weak spot belongs to exactly one of the three questions;
// - the shield (Safe?) is on exactly the moves that were not safe themselves;
// - one Safe? sentence, written once, for every screen and the coach;
// - the older words are gone from the app, the coach and the coach's handbook.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CheckKind, LeakCause, SpotId } from '../contracts/types';
import { CHECK_NAMES, checkInSentence } from '../eval/checks';
import { LEAK_NAMES } from '../eval/names';
import { SPOTS, SPOT_ORDER, spotCoachLabel, spotLabel } from '../eval/spots';
import { LOOK_DOT, LOOK_LINES } from '../simple/looks';
import { QUESTION_FOR_THEME, summarise } from '../ui/play/safetyNet';
import {
  FRAMEWORK, LINE_COLOR, SAFE_QUESTION, SAFE_WHY, finderOf, groupOf, groupOfSpot, isUnsafeCause, isUnsafeCheck, lineOfCheck,
} from './lines';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8');

/** Every source and handbook file under the given folders, as paths from the app folder with forward slashes. */
function files(dirs: string[]): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const name of readdirSync(abs)) {
      const p = join(abs, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|md)$/.test(name)) out.push(relative(APP, p).split('\\').join('/'));
    }
  };
  for (const d of dirs) walk(join(APP, d));
  return out.sort();
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LINES = ['threat', 'chance', 'better'];
const CAUSES = Object.keys(LEAK_NAMES) as LeakCause[];
const KINDS = Object.keys(CHECK_NAMES) as CheckKind[];

describe('no "safe" question comes out of anything', () => {
  it('the list has three questions, and the colours are the three of the questions', () => {
    expect(FRAMEWORK.map((l) => l.id)).toEqual(LINES);
    expect(FRAMEWORK.map((l) => l.name)).toEqual(['Threat?', 'Chance?', 'Better?']);
    expect(Object.keys(LINE_COLOR).sort()).toEqual(['blue', 'green', 'red']);
  });

  it('every kind of mistake, measured question and weak spot lands on one of the three, or on none', () => {
    const seen: (string | null)[] = [];
    for (const c of CAUSES) {
      seen.push(groupOf({ cause: c }).line, finderOf(START, 'e2e4', { cause: c })?.line ?? null);
    }
    for (const k of KINDS) seen.push(lineOfCheck(k));
    for (const id of SPOT_ORDER) {
      seen.push(SPOTS[id].line, groupOfSpot(id).line, groupOf({ spot: id }).line, finderOf(START, 'e2e4', { spot: id })?.line ?? null);
    }
    for (const line of seen) if (line !== null) expect(LINES).toContain(line);
    expect(seen).not.toContain('safe');
  });

  it('a game with the coach counts its stops under the three questions, never under a Safe? row', () => {
    const s = summarise(KINDS.map((k, i) => ({ fenBefore: String(i), question: k, fixed: false })));
    expect(s.byLine.map((r) => r.line)).toEqual(['threat', 'chance', null]);
    expect(s.byLine[0]).toEqual({ line: 'threat', count: 2, unsafe: 1 });
  });

  it('the board colours have no orange: red, blue and a dashed red ring', () => {
    expect(LOOK_LINES.map((l) => l.title)).toEqual(['Red', 'Blue', 'Red ring']);
    expect(Object.values(LOOK_DOT)).not.toContain('#eb7a00');
    expect(new Set(Object.values(LOOK_DOT))).toEqual(new Set(['#d81e1e', '#0f73cf']));
  });
});

describe('every weak spot belongs to exactly one of the three questions', () => {
  // [question, shield]: the shield marks a move that was not safe itself. The saved ids stay as they are.
  const TABLE: Record<SpotId, [string, boolean]> = {
    'threat.ignored': ['threat', false],
    'safe.mate': ['threat', true],
    'safe.into_take': ['threat', true],
    'safe.exposed': ['threat', true],
    'safe.fork': ['threat', true],
    'safe.check': ['threat', true],
    'safe.trapped': ['threat', true],
    'safe.guard_taken': ['threat', true],
    'safe.pawn_through': ['threat', true],
    'safe.later': ['threat', true],
    'chance.mate': ['chance', false],
    'chance.free_piece': ['chance', false],
    'chance.trade': ['chance', false],
    'chance.fork': ['chance', false],
    'chance.check': ['chance', false],
    'chance.attack': ['chance', false],
    'chance.wrong_piece': ['chance', false],
    'chance.later': ['chance', false],
    'better.opening': ['better', false],
    'better.endgame': ['better', false],
    'better.winning': ['better', false],
    'better.calm': ['better', false],
  };

  it('the whole table, in the order of the list', () => {
    expect(SPOT_ORDER).toEqual(Object.keys(TABLE));
    expect(Object.fromEntries(SPOT_ORDER.map((id) => [id, [SPOTS[id].line, SPOTS[id].shield]]))).toEqual(TABLE);
    for (const id of SPOT_ORDER) expect(groupOfSpot(id)).toEqual({ line: TABLE[id][0], shield: TABLE[id][1] });
  });

  it('a label names the question it belongs to', () => {
    expect(spotLabel('safe.into_take')).toBe('Threat? Moving a piece where it gets taken');
    expect(spotLabel('chance.fork')).toBe('Chance? Missing a fork');
    for (const id of SPOT_ORDER) expect(spotLabel(id)).not.toContain('Safe?');
  });

  it('says "take", like the word of the list, never "capture"', () => {
    for (const id of SPOT_ORDER) expect(SPOTS[id].name, id).not.toMatch(/captur/i);
    expect(SPOTS['safe.exposed'].name).toBe('Leaving another piece open to be taken');
  });
});

describe('the shield: exactly the moves that were not safe themselves', () => {
  it('on the nine weak spots that used to be "Safe?", and no other', () => {
    const shielded = SPOT_ORDER.filter((id) => SPOTS[id].shield);
    expect(shielded).toEqual(SPOT_ORDER.filter((id) => id.startsWith('safe.')));
    expect(shielded).toHaveLength(9);
  });

  it('the coach is told it at the end of the label, after the name', () => {
    for (const id of SPOT_ORDER) {
      expect(spotCoachLabel(id)).toBe(SPOTS[id].shield ? `${spotLabel(id)} (Safe?)` : spotLabel(id));
    }
  });

  it('on a hung piece, walking into a trick, and allowing checkmate: the broad kinds of an unsafe move', () => {
    expect(CAUSES.filter(isUnsafeCause).sort()).toEqual(['allowed_mate', 'hung_piece', 'walked_into_tactic']);
    expect(KINDS.filter(isUnsafeCheck)).toEqual(['my_move_safe']);
    // a stop in a game counts "allowed checkmate" as an unsafe move too
    expect(QUESTION_FOR_THEME.allowed_mate).toBe('my_move_safe');
    expect(QUESTION_FOR_THEME.hung_piece).toBe('my_move_safe');
  });

  it('the precise weak spot decides when the move has one, the broad kind only when it has none', () => {
    expect(groupOf({ cause: 'hung_piece' })).toEqual({ line: 'threat', unsafe: true });
    expect(groupOf({ cause: 'hung_piece', spot: 'threat.ignored' })).toEqual({ line: 'threat', unsafe: false });
    expect(groupOf({ cause: 'quiet_mistake', spot: 'safe.into_take' })).toEqual({ line: 'threat', unsafe: true });
    expect(groupOf({ cause: 'missed_shot', spot: 'better.calm' })).toEqual({ line: 'better', unsafe: false });
    expect(groupOf({})).toEqual({ line: null, unsafe: false });
  });
});

describe('one Safe? sentence for the whole app', () => {
  it('is written once, in the list, and every screen and the coach use it', () => {
    expect(SAFE_QUESTION).toBe('Safe? After my move, can they check, take or attack?');
    const holders = files(['src', 'server/coach'])
      .filter((f) => !f.endsWith('.test.ts') && !f.endsWith('.md'))
      .filter((f) => /can they check, take or attack/i.test(read(f)));
    expect(holders).toEqual(['src/framework/lines.ts']);
    expect(`${CHECK_NAMES.my_move_safe.short} ${CHECK_NAMES.my_move_safe.question}`).toBe(SAFE_QUESTION);
  });

  it('the coach\'s handbook holds the same words, since it cannot use the constant', () => {
    const style = read('coach/handbook/style.md');
    expect(style).toContain(SAFE_QUESTION);
    expect(style).toContain(SAFE_WHY);
  });

  it('says why Safe? sits under Threat?, once', () => {
    expect(SAFE_WHY).toBe('Safe? is the Threat? question asked about your own move. Ask it before you let go of the piece, whichever step found the move.');
    expect(checkInSentence('my_move_safe')).toBe('"Safe?" before letting go of the piece');
  });
});

describe('the older words are gone', () => {
  const BANNED: [RegExp, string][] = [
    [/four questions/i, 'four questions'],
    [/Threat\? Chance\? Safe\?/, 'the older three questions'],
    [/Chance\? Better\? Safe\?/, 'Safe? as a fourth step'],
    [/Safe\? moment/, 'a Safe? moment'],
    [/Safe\?[^\n]{0,20}\borange\b/i, 'Safe? in orange'],
    [/(Threat|Chance|Better|Safe)\? checks?\b/, 'a question called a check'],
    [/After my move, what can they take\?/, 'the older Safe? line'],
    [/After my move: what is in danger/, 'the older Safe? question'],
    [/What of theirs is in danger\? Do I have a check\?/, 'the older Chance? question'],
    [/What does their move attack, and what of mine is in danger now\?/, 'the older Threat? question'],
  ];

  it('in the app, the coach and its handbook (the core folder has its own check below)', () => {
    const found: string[] = [];
    for (const f of files(['src', 'server/coach', 'coach/handbook'])) {
      if (f.endsWith('.test.ts') || f.startsWith('src/core/')) continue;
      const text = read(f);
      for (const [re, what] of BANNED) if (re.test(text)) found.push(`${f}: ${what}`);
    }
    expect(found).toEqual([]);
  });

  it('the first line of the two core files that name the routine', () => {
    for (const f of ['src/core/spots.ts', 'src/core/checks.ts']) {
      const first = read(f).split('\n')[0];
      for (const [re, what] of BANNED) expect(re.test(first), `${f}: ${what}`).toBe(false);
    }
  });

  it('the framework itself has no orange', () => {
    for (const f of files(['src/framework', 'src/ui/framework'])) {
      if (f.endsWith('.test.ts')) continue;
      expect(/orange|--color-warn|\bwarn\b/.test(read(f)), f).toBe(false);
    }
  });

  it('the handbook gives the three in order, and says Safe? is no fourth one', () => {
    const style = read('coach/handbook/style.md');
    const at = ['1. Threat?', '2. Chance?', '3. Better?'].map((s) => style.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(style).toContain('Safe? is not a fourth question');
  });
});
