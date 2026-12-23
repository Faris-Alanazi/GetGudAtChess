// Two times against each other, for blitz or for rapid: the ten main numbers and the weak spots, before and after, and which
// of them really changed. Used for a month (eval/monthly.ts) and for a week (eval/week.ts).
//
// The ten main numbers are tested together (eval/chance.ts), the weak spots as a second list. When nothing changed, a list
// stays silent about 9 times in 10 (or as often as `level` says). A change the clock alone could make is never judged.
import type { GameRecord, ScoreUnit, SpotId } from '../contracts/types';
import { chanceOfChange, realChanges, together, type ChanceGame, type Part } from './chance';
import { clockAllows, clockChange, usualClock, type ClockChange } from './sameClock';
import { SPOT_LIST } from './spots';

export type MonthUnit = ScoreUnit | 'perGame' | 'rating';
export type Trend = 'better' | 'worse' | null;

/** How often the whole list speaks when nothing changed. */
export const SUMMARY_LEVEL = 0.1;

export interface SummaryItem {
  id: string;
  name: string;
  unit: MonthUnit;
  higherIsBetter: boolean;
  from: number;
  to: number;
  verdict: Trend;
  spot?: SpotId;
}
export interface Compared {
  /** The main numbers, always all of them, in their fixed order. */
  main: SummaryItem[];
  /** Weak spots that really came up more or less often; mostly empty. */
  spots: SummaryItem[];
  /** His clock in the two times: when it changed, one direction is never judged. */
  clock: { change: ClockChange; before: string; after: string };
}

/** The main numbers. `part`: the piece of a game it is counted from. `flip`: the piece counts the good ones, this number the others. */
export const MAIN: { id: string; part: string; name: string; unit: MonthUnit; higherIsBetter: boolean; flip?: true }[] = [
  { id: 'score', part: 'score', name: 'Points scored', unit: 'percent', higherIsBetter: true },
  { id: 'accuracy', part: 'accuracy', name: 'Accuracy', unit: 'percent', higherIsBetter: true },
  { id: 'blunders', part: 'blunders', name: 'Blunders a game', unit: 'perGame', higherIsBetter: false },
  { id: 'mistakes', part: 'mistakes', name: 'Mistakes a game', unit: 'perGame', higherIsBetter: false },
  { id: 'unsafe', part: 'safety', name: 'Unsafe moves in 100', unit: 'per100moves', higherIsBetter: false, flip: true },
  { id: 'threats', part: 'threat_awareness', name: 'Their threats you stopped', unit: 'percent', higherIsBetter: true },
  { id: 'punish', part: 'punishing_mistakes', name: 'Their mistakes you used', unit: 'percent', higherIsBetter: true },
  { id: 'won', part: 'converting', name: 'Games you won after being clearly ahead', unit: 'percent', higherIsBetter: true },
  { id: 'low', part: 'time_trouble', name: 'Games very low on time', unit: 'percent', higherIsBetter: false, flip: true },
  { id: 'flag', part: 'not_flagged', name: 'Losses on the clock', unit: 'percent', higherIsBetter: false, flip: true },
];

/** `pieces`: every game's piece of each number (eval/gameParts.ts), by game id. */
export function compareTimes(before: GameRecord[], after: GameRecord[], pieces: Map<string, ReadonlyMap<string, Part>>, level = SUMMARY_LEVEL): Compared {
  const spots = SPOT_LIST.filter((s) => s.named);
  const flip = (p: Part | undefined): Part | undefined => p && [100 * p[1] - p[0], p[1]];
  const of = (l: GameRecord[]): ChanceGame[] => l.map((g) => {
    const p = pieces.get(g.id)!;
    return { at: g.playedAt, parts: [...MAIN.map((m) => (m.flip ? flip(p.get(m.part)) : p.get(m.part))), ...spots.map((s) => p.get(`spot:${s.id}`))] };
  });
  const a = of(before), b = of(after);
  const luck = chanceOfChange(a, b, MAIN.length + spots.length, { shuffles: 4999 });
  const clock = clockChange(before, after);
  const verdicts = [
    ...realChanges(luck.slice(0, MAIN.length), level),
    ...realChanges(luck.slice(MAIN.length), level),
  ];
  const item = (k: number, d: { id: string; name: string; unit: MonthUnit; higherIsBetter: boolean; spot?: SpotId }): SummaryItem | null => {
    const from = together(a, k), to = together(b, k);
    if (from === null || to === null) return null;
    const better = to > from === d.higherIsBetter;
    return {
      id: d.id, name: d.name, unit: d.unit, higherIsBetter: d.higherIsBetter, from, to, ...(d.spot ? { spot: d.spot } : {}),
      verdict: verdicts[k] && clockAllows(clock, better) ? (better ? 'better' : 'worse') : null,
    };
  };
  return {
    main: MAIN.flatMap((m, k) => item(k, m) ?? []),
    spots: spots.flatMap((s, k) => item(MAIN.length + k, { id: `spot:${s.id}`, name: s.name, unit: 'perGame', higherIsBetter: false, spot: s.id }) ?? [])
      .filter((x) => x.verdict),
    clock: { change: clock, before: usualClock(before), after: usualClock(after) },
  };
}
