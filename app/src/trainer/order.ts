// The order of the kinds of questions in a session: they take turns.
import type { TrainerItem } from './types';

/**
 * Puts kinds in an order where the same kind comes as rarely as possible twice in a row: the most frequent one fills the
 * gaps between the others, evenly, the fuller gaps first.
 */
export function spread<K extends string>(counts: Partial<Record<K, number>>): K[] {
  const kinds = (Object.entries(counts) as [K, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!kinds.length) return [];
  const [[main, n], ...rest] = kinds;
  const others = spread(Object.fromEntries(rest) as Partial<Record<K, number>>);
  const gaps = others.length + 1;
  const sizes = Array.from({ length: gaps }, (_, i) => Math.floor(((i + 1) * n) / gaps) - Math.floor((i * n) / gaps)).reverse();
  return sizes.flatMap((size, i) => [...Array<K>(size).fill(main), ...others.slice(i, i + 1)]);
}

/** The order of the kinds in a session: a puzzle first when there is one. */
export function orderKinds(counts: Record<TrainerItem['kind'], number>): TrainerItem['kind'][] {
  const order = spread(counts);
  if (!counts.puzzle || order[0] === 'puzzle') return order;
  return ['puzzle', ...spread({ ...counts, puzzle: counts.puzzle - 1 })];
}
