// "Which openings work for me?" (the tab "Opening results" of Progress): his openings by colour, those he really plays on
// top, the points each brings, and which of them score better or worse than luck would make them. The games are counted by
// eval/openings.ts.
import type { Color, OpeningRow } from '../contracts/types';
import { realChanges } from './chance';
import { luckOf } from './stats';

/** An opening with fewer games than this says nothing by itself. */
export const OPENING_MIN = 10;
/** So many openings of a colour are shown at least, also when none has that many games. */
const SHOWN_MIN = 3;
/** When every opening scores the same, the whole page still stays silent about 9 times in 10, as the months do (eval/compare.ts). */
const LEVEL = 0.1;
/** Standing better after move 12: at least this winning chance. 51 or 52 is even. */
const BETTER = 53;

export interface OpeningResult extends OpeningRow {
  /** Percent of the points he could make: a win counts 1, a draw a half. */
  points: number;
  /** Only where luck would hardly make the gap to his other games of that colour. */
  verdict: 'strong' | 'needs_work' | null;
}
export interface OpeningSide {
  color: Color;
  /** Every game of that colour together. */
  all: OpeningResult;
  /** The openings he plays most: all with OPENING_MIN games or more, and never fewer than SHOWN_MIN. The headline counts these. */
  main: OpeningResult[];
  /** The others, with fewer games each. */
  more: OpeningResult[];
}
export interface OpeningReport { games: number; sides: OpeningSide[] }

const pointsOf = (r: OpeningRow): number => (r.games ? (100 * (r.wins + r.draws / 2)) / r.games : 0);

function together(color: Color, rows: OpeningRow[]): OpeningResult {
  const sum = (f: (r: OpeningRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const analysed = sum((r) => r.analysed);
  const all: OpeningRow = {
    family: 'All openings', color, games: sum((r) => r.games), wins: sum((r) => r.wins), draws: sum((r) => r.draws), losses: sum((r) => r.losses),
    analysed, winAtMove12: analysed ? sum((r) => (r.winAtMove12 ?? 0) * r.analysed) / analysed : null,
  };
  return { ...all, points: pointsOf(all), verdict: null };
}

/** How often luck alone puts an opening this far from his other games of the same colour. */
function luck(r: OpeningRow, all: OpeningResult): number {
  const others = all.games - r.games;
  if (others < OPENING_MIN) return 1;
  const mean = all.points / 100, mine = pointsOf(r) / 100;
  const rest = (mean * all.games - mine * r.games) / others;
  const spread = (all.wins + all.draws / 4) / all.games - mean ** 2;
  return spread > 0 ? luckOf((mine - rest) / Math.sqrt(spread * (1 / r.games + 1 / others))) : 1;
}

/** `rows`: one for each opening and colour, most played first (openingsTable). */
export function openingReport(rows: OpeningRow[]): OpeningReport {
  const colours = (['white', 'black'] as const).map((color) => {
    const list = rows.filter((r) => r.color === color);
    return { color, list, all: together(color, list) };
  }).filter((c) => c.list.length);
  // every opening looked at is another try for luck, so all of them are judged together
  const often = colours.flatMap((c) => c.list.filter((r) => r.games >= OPENING_MIN).map((r) => ({ r, all: c.all })));
  const real = realChanges(often.map((x) => luck(x.r, x.all)), LEVEL);
  const clear = new Set(often.filter((_, i) => real[i]).map((x) => x.r));
  return {
    games: rows.reduce((s, r) => s + r.games, 0),
    sides: colours.map(({ color, list, all }) => {
      const results = list.map((r): OpeningResult => {
        const points = pointsOf(r);
        return { ...r, points, verdict: clear.has(r) ? (points > all.points ? 'strong' : 'needs_work') : null };
      });
      const shown = Math.max(SHOWN_MIN, results.filter((r) => r.games >= OPENING_MIN).length);
      return { color, all, main: results.slice(0, shown), more: results.slice(shown) };
    }),
  };
}

/** What he sees first: how often his openings bring him the better position. */
export function openingHeadline(r: OpeningReport): string {
  const main = r.sides.flatMap((s) => s.main);
  if (!main.some((x) => x.games >= OPENING_MIN)) return 'Too few games in one opening to say much yet.';
  const known = main.filter((x) => x.winAtMove12 !== null);
  if (!known.length) return 'Your openings and their points. The engine has not looked at them yet.';
  const n = known.length, good = known.filter((x) => Math.round(x.winAtMove12!) >= BETTER).length;
  if (n === 1) return `After move 12 you ${good ? 'stand' : 'do not stand'} better in your main opening.`;
  const part = good === n ? (n === 2 ? 'both of your' : `all ${n} of your`) : `${good || 'none'} of your ${n}`;
  return `After move 12 you stand better in ${part} main openings.`;
}

/** One opening in one line: "49 games: 26 won, 5 drawn, 18 lost". */
export function openingWords(r: Pick<OpeningRow, 'games' | 'wins' | 'draws' | 'losses'>): string {
  const parts = [r.wins ? `${r.wins} won` : '', r.draws ? `${r.draws} drawn` : '', r.losses ? `${r.losses} lost` : ''].filter(Boolean).join(', ');
  return `${r.games} game${r.games === 1 ? '' : 's'}: ${parts}`;
}
