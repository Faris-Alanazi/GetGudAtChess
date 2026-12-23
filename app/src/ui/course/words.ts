// The sentences of the openings pages: an opening's next step and the link that does it, why the map points at one, and
// how often a trap works.
import type { MapPick } from '../../course/map';
import type { NextStep } from '../../course/shelf';
import { moveLabel } from '../../course/trainer';
import type { Color, OpeningDef } from '../../course/types';

const some = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
export const pct = (share: number): string => `${Math.round(100 * share)}%`;
export const sideName = (c: Color) => (c === 'white' ? 'White' : 'Black');

/** The other side's first move as he reads it: "1.d4", or "1...c5" when he has White. */
export const metText = (side: Color, san: string): string => `${moveLabel(side === 'white' ? 2 : 1)}${san}`;

export function stepWords(o: OpeningDef, step: NextStep, begun: boolean): { text: string; button: string; to: string } {
  const page = `/train/openings/${o.id}`;
  const lines = some(step.count, 'line');
  if (step.kind === 'refresh') return { text: `${lines} to refresh`, button: 'Refresh', to: `${page}?mode=practice` };
  if (step.kind === 'practise') return { text: `${lines} to practise`, button: 'Practise', to: `${page}?mode=practice` };
  if (step.kind === 'mixed') return { text: 'Every line learned', button: 'Mixed practice', to: `${page}?mode=practice&mixed=1` };
  if (begun) return { text: `${lines} to learn`, button: 'Learn the next line', to: `/train/openings/${step.lineId}` };
  // a new opening starts on its own page, which opens on the plan
  return { text: o.plans?.length ? 'Starts with the plan' : `${lines} to learn`, button: 'Start', to: page };
}

export function adviceWords(p: MapPick): string {
  const met = `You meet ${metText(p.side, p.san)} in ${pct(p.share)} of your games with ${sideName(p.side)}`;
  const why = p.worse ? `${met} and score ${pct(p.score)} there, usually ${pct(p.usual)}.` : `${met} and have nothing for it yet.`;
  return p.few ? `${why} Only ${some(p.games, 'game')} so far, so this may change.` : why;
}

/** Of the games that reached an opening. */
export const lastGames = (n: number): string => `In your last ${n === 1 ? 'game' : `${n} games`} here`;

/** `of100`: how many of 100 players make the mistake of a trap where it can be made. */
export const mistakeWords = (of100: number): string =>
  (of100 < 1 ? 'Fewer than 1 of 100 players make this mistake here.' : `${Math.round(of100)} of 100 players ${Math.round(of100) === 1 ? 'makes' : 'make'} this mistake here.`);
