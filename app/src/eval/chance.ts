// Is a change more than luck? The one chance test of the Progress page (months, "Is it working?").
//
// How it works, in words: take all the games of both times, forget which time each playing day belongs to, deal the days
// out again a thousand times, and count how often that alone makes a change as big as the real one. Whole days are dealt
// out, not single games: games of one day are alike (the same clock, the same form), so single games would make luck look
// smaller than it is (on real games, up to five times).

/**
 * Random numbers from 0 to 1 that are the same every time for the same seed (mulberry32), so a page never says something
 * else after a reload and a test never fails by luck.
 */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One game's piece of a number: over many games the number is the sum of the first over the sum of the second. */
export type Part = readonly [sum: number, weight: number];

/** A game for the test: when it was played, and its piece of each number tested (undefined: it says nothing about that one). */
export interface ChanceGame { at: number; parts: (Part | undefined)[] }

const dayOf = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** The number the games make together; null when none of them says anything about it. */
export function together(games: ChanceGame[], i: number): number | null {
  let sum = 0, weight = 0;
  for (const g of games) {
    const p = g.parts[i];
    if (p) { sum += p[0]; weight += p[1]; }
  }
  return weight > 0 ? sum / weight : null;
}

/**
 * For each number: how often luck alone makes a change at least as big as the real one between `before` and `after`,
 * from 0 to 1. 1 when one of the two times says nothing about it.
 */
export function chanceOfChange(before: ChanceGame[], after: ChanceGame[], numbers: number, opts: { shuffles?: number; seed?: number } = {}): number[] {
  const shuffles = opts.shuffles ?? 999;
  const days = new Map<string, { after: boolean; sums: Float64Array }>();
  const add = (g: ChanceGame, isAfter: boolean) => {
    // a day that touches both times counts as two: its games are already apart
    const key = `${isAfter ? 'a' : 'b'}${dayOf(g.at)}`;
    let d = days.get(key);
    if (!d) days.set(key, d = { after: isAfter, sums: new Float64Array(numbers * 2) });
    for (let i = 0; i < numbers; i++) {
      const p = g.parts[i];
      if (p) { d.sums[2 * i] += p[0]; d.sums[2 * i + 1] += p[1]; }
    }
  };
  before.forEach((g) => add(g, false));
  after.forEach((g) => add(g, true));

  const all = [...days.values()];
  const total = new Float64Array(numbers * 2);
  for (const d of all) for (let k = 0; k < total.length; k++) total[k] += d.sums[k];
  const picked = new Float64Array(numbers * 2);
  /** The change of every number when the days in `idx` (the first `n`) are one time and all the others the other time. */
  const change = (idx: number[], n: number, out: Float64Array) => {
    picked.fill(0);
    for (let j = 0; j < n; j++) {
      const s = all[idx[j]].sums;
      for (let k = 0; k < picked.length; k++) picked[k] += s[k];
    }
    for (let i = 0; i < numbers; i++) {
      const w = picked[2 * i + 1], rest = total[2 * i + 1] - w;
      out[i] = w > 0 && rest > 0 ? Math.abs(picked[2 * i] / w - (total[2 * i] - picked[2 * i]) / rest) : -1;
    }
  };

  const later = all.flatMap((d, i) => (d.after ? [i] : []));
  const real = new Float64Array(numbers);
  change(later, later.length, real);
  const hits = new Float64Array(numbers);
  const rnd = randomFrom(opts.seed ?? 1);
  const order = all.map((_, i) => i);
  const now = new Float64Array(numbers);
  for (let s = 0; s < shuffles; s++) {
    for (let i = 0; i < later.length; i++) {
      const j = i + Math.floor(rnd() * (order.length - i));
      [order[i], order[j]] = [order[j], order[i]];
    }
    change(order, later.length, now);
    for (let i = 0; i < numbers; i++) if (now[i] >= real[i] - 1e-9) hits[i]++;
  }
  return Array.from(real, (r, i) => (r < 0 ? 1 : (hits[i] + 1) / (shuffles + 1)));
}

/**
 * Which of several numbers tested together really changed. Every number tested is another try for luck, so the bar rises
 * with their count: when nothing changed at all, the whole list stays silent all but `level` of the time (0.1: 9 times in
 * 10), and when something did, at most about that share of what it marks is luck (Benjamini and Hochberg).
 */
export function realChanges(chances: number[], level: number): boolean[] {
  const sorted = [...chances].sort((a, b) => a - b);
  let bar = -1;
  sorted.forEach((p, i) => { if (p <= (level * (i + 1)) / sorted.length + 1e-12) bar = p; });
  return chances.map((p) => p <= bar);
}
