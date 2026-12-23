// Which puzzle of the collection comes next: close to the rating asked for, never one he has had, and, when it should train
// a weak spot, one whose solution really does (ideas.ts), not only one with the right label.
import type { SpotId } from '../contracts/types';
import type { RushPuzzle, RushTheme } from '../rush/types';
import { SEARCH_IN, trains } from './ideas';
import type { Level, ThemeLevel } from './types';

/** How far from the rating asked for, step by step. A puzzle for a weak spot is not looked for beyond the third step. */
const STEPS = [75, 150, 300, 600, Infinity];
const AIM_STEPS = 3;
/** Solutions looked at per weak spot and step: about 2 ms each. */
const TRIES = 40;

export interface Wish {
  target: number;
  /** Not these: he has had them. */
  skip: (id: string) => boolean;
  /** It must train one of these, the first one if it can. */
  spots?: SpotId[];
  /** How much better or worse he is at this puzzle's kind than overall. */
  shift?: (p: RushPuzzle) => number;
}

const BUCKET = 50;
const byRating = new WeakMap<RushPuzzle[], Map<number, RushPuzzle[]>>();

/** The puzzles around a rating. The collection holds more than 50,000, so they are put in drawers once. */
function near(pool: RushPuzzle[], rating: number, within: number): RushPuzzle[] {
  if (within === Infinity) return pool;
  let drawers = byRating.get(pool);
  if (!drawers) {
    drawers = new Map();
    for (const p of pool) {
      const k = Math.floor(p.rating / BUCKET);
      const list = drawers.get(k);
      if (list) list.push(p); else drawers.set(k, [p]);
    }
    byRating.set(pool, drawers);
  }
  const out: RushPuzzle[] = [];
  for (let k = Math.floor((rating - within) / BUCKET); k <= Math.floor((rating + within) / BUCKET); k++) out.push(...(drawers.get(k) ?? []));
  return out;
}

/** Takes from a list at random, each one once, until `ok` says yes. */
function draw<T>(list: T[], rng: () => number, ok: (x: T) => boolean, tries = Infinity): T | null {
  const left = [...list];
  for (let i = 0; i < tries && left.length; i++) {
    const at = Math.min(left.length - 1, Math.floor(rng() * left.length));
    const x = left[at];
    left[at] = left[left.length - 1];
    left.pop();
    if (ok(x)) return x;
  }
  return null;
}

/** The next puzzle, or null when there is none (or none that trains what was asked for near that rating). */
export function pickPuzzle(pool: RushPuzzle[], wish: Wish, rng: () => number): { puzzle: RushPuzzle; spot?: SpotId } | null {
  const shift = wish.shift ?? (() => 0);
  const widest = wish.shift ? 300 : 0;
  for (const [i, within] of STEPS.entries()) {
    if (wish.spots?.length && i >= AIM_STEPS) return null;
    const around = near(pool, wish.target, within + widest)
      .filter((p) => Math.abs(p.rating - shift(p) - wish.target) <= within && !wish.skip(p.id));
    if (!wish.spots?.length) {
      const puzzle = draw(around, rng, (p) => !!p.fen);
      if (puzzle) return { puzzle };
      continue;
    }
    for (const spot of wish.spots) {
      const themes = SEARCH_IN[spot];
      if (!themes) continue;
      const puzzle = draw(around.filter((p) => p.themes.some((t) => themes.includes(t))), rng, (p) => !!p.fen && trains(p, spot), TRIES);
      if (puzzle) return { puzzle, spot };
    }
  }
  return null;
}

/** How his level at a puzzle's kinds differs from his level overall (0 for kinds without enough answers yet). */
export function levelShift(overall: Level, themes: ThemeLevel[]): (p: RushPuzzle) => number {
  const by = new Map<RushTheme, number>(themes.map((t) => [t.theme, t.rating - overall.rating]));
  return (p) => {
    const known = p.themes.map((t) => by.get(t)).filter((x): x is number => x !== undefined);
    return known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : 0;
  };
}
