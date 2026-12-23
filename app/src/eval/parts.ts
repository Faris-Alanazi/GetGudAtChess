// "How good is each part of my game?" in numbers: twelve parts of his game, each with the one number that says the most about
// it and the others behind it, against the players he faced; and what his mistakes cost him, the costliest kind first.
// Every skill (eval/names.ts) and every weak spot (eval/spots.ts) has one place here, so nothing is said twice. The page
// (ui/evaluation/PartsOfMyGame.tsx) and the coach's ready answers (coach/brain/progress.ts) read the same report.
import type { GameAnalysis, GameRecord, Headline, Matrix, ScoreUnit, SkillScore, SpotId } from '../contracts/types';
import type { Book } from '../core/openings';
import type { SummaryItem } from './compare';
import { lossReport, monthsBack, type LossReport } from './lossReport';
import { allSkills, computeMatrix } from './matrix';
import { monthSummary, type Month, type MonthSummary, type MonthlySpeed } from './monthly';
import { COUNTS } from './names';
import { recentSpots, type SpotLeak } from './spots';
import { peersMatrix, verdictStrength, withVerdicts } from './verdict';

export type PartId = 'opening' | 'middlegame' | 'endgame' | 'safety' | 'threats' | 'chances' | 'king' | 'first' | 'won' | 'bad' | 'clock' | 'after';
/** well: clearly better than the players he faces. work: clearly behind them. same: no clear gap. unknown: nothing to say yet. */
export type PartState = 'well' | 'work' | 'same' | 'unknown';

interface PartDef {
  id: PartId;
  name: string;
  /** Behind "You are better than the players you face …". */
  phrase: string;
  /** The skill whose number stands in the row, and the others of this part. */
  main: string;
  more?: string[];
  /** The kinds of costly move that belong to it (eval/spots.ts). */
  spots?: SpotId[];
  /** The numbers of a month (eval/compare.ts) that belong to it. */
  months?: string[];
}

/** In the order of a game, then what goes on through all of it. */
export const PARTS: PartDef[] = [
  { id: 'opening', name: 'The opening', phrase: 'in the opening', main: 'opening_accuracy', more: ['opening_result', 'opening_habits', 'first_move_white'], spots: ['better.opening'] },
  { id: 'middlegame', name: 'The middle game', phrase: 'in the middle game', main: 'middlegame_accuracy', more: ['middlegame_clean'], spots: ['better.calm'] },
  { id: 'endgame', name: 'The endgame', phrase: 'in the endgame', main: 'endgame_accuracy', more: ['endgame_clean', 'endgame_results', 'stalemate_free'], spots: ['better.endgame', 'safe.pawn_through'] },
  {
    id: 'safety', name: 'Not giving pieces away', phrase: 'at not giving pieces away', main: 'safety', months: ['unsafe'],
    spots: ['safe.into_take', 'safe.exposed', 'safe.fork', 'safe.check', 'safe.trapped', 'safe.guard_taken', 'safe.later'],
  },
  { id: 'threats', name: 'Seeing their threats', phrase: 'at seeing their threats', main: 'threat_awareness', spots: ['threat.ignored'], months: ['threats'] },
  {
    id: 'chances', name: 'Using their mistakes', phrase: 'at using their mistakes', main: 'punishing_mistakes', more: ['spotting_chances', 'checkmating', 'forcing_scan'], months: ['punish'],
    spots: ['chance.mate', 'chance.free_piece', 'chance.trade', 'chance.fork', 'chance.check', 'chance.attack', 'chance.wrong_piece', 'chance.later'],
  },
  { id: 'king', name: 'Keeping your king safe', phrase: 'at keeping your king safe', main: 'king_own', more: ['castling'], spots: ['safe.mate'] },
  { id: 'first', name: 'Avoiding the first big mistake', phrase: 'at avoiding the first big mistake', main: 'first_mistake' },
  { id: 'won', name: 'Winning won games', phrase: 'at winning won games', main: 'converting', spots: ['better.winning'], months: ['won'] },
  { id: 'bad', name: 'Saving bad games', phrase: 'at saving bad games', main: 'defending' },
  { id: 'clock', name: 'Using your clock', phrase: 'with your clock', main: 'time_trouble', more: ['not_flagged', 'pace', 'took_time', 'short_time_clean', 'not_rushed'], months: ['low', 'flag'] },
  { id: 'after', name: 'Staying calm', phrase: 'at staying calm', main: 'after_mistake', more: ['tilt', 'session_length', 'steady_play', 'vs_strength'] },
];

export interface PartNumber {
  id: string;
  /** What it counts. */
  what: string;
  unit: ScoreUnit;
  you: number | null;
  /** The players he faced, in the same games; null when comparing with them would not be fair, or is not worked out yet. */
  they: number | null;
  /** Some numbers compare with his own other games instead. */
  other: number | null;
  state: PartState;
  /** Too few examples to judge it. */
  few: boolean;
}

/** A real change in the latest month, for blitz or for rapid: the same one the tab "Months" shows. */
export interface PartChange { speed: MonthlySpeed; month: Month; item: SummaryItem }

export interface PartOfGame {
  id: PartId;
  name: string;
  phrase: string;
  state: PartState;
  /** The number of its row: the main one, or the one that is clearly behind. */
  main: PartNumber;
  more: PartNumber[];
  /** The kinds of costly move that belong to it, the costliest first, without those that stand in `costs`. */
  mistakes: Cost[];
  changes: PartChange[];
}

/** A kind of costly move, and what it did to him. */
export interface Cost {
  leak: SpotLeak;
  /** Lost games of the last three months this kind of move decided. */
  decided: number;
  changes: PartChange[];
}

export interface PartsReport {
  /** The analysed games it counts. */
  games: number;
  /** False while the players he faced are still being worked out: then nothing is judged. */
  compared: boolean;
  /** What he does well (at most WELL_SHOWN), the clearest first. */
  well: PartOfGame[];
  /** Every other part: what needs work first, then what is strong too, then in the order of a game. */
  rest: PartOfGame[];
  /** The costliest kinds of mistake that have a pattern to see (COSTS_SHOWN). Every other kind stands at its part. */
  costs: Cost[];
  /** All his moves together, and theirs. */
  whole: { you: Headline; they: Headline | null; changes: PartChange[] };
  /** The latest month against the ones before, per speed (null: too few games to compare), and every real change in them. */
  months: Partial<Record<MonthlySpeed, MonthSummary | null>>;
  changes: PartChange[];
}

export const WELL_SHOWN = 3;
export const COSTS_SHOWN = 3;

const stateOf = (s: SkillScore): PartState => (s.verdict === 'strong' ? 'well' : s.verdict === 'needs_work' ? 'work' : s.verdict === 'ok' ? 'same' : 'unknown');

function numberOf(s: SkillScore, they: SkillScore | undefined): PartNumber {
  const y = s.yardstick;
  return {
    id: s.id, what: COUNTS[s.id] ?? s.name, unit: s.unit, you: s.value, state: stateOf(s), few: s.noVerdict === 'few_examples',
    // against an even result their number is the other half: when he has 60, they have 40
    they: s.value === null ? null : y?.kind === 'even' ? 100 - s.value : y?.kind === 'peers' ? y.value : s.noVerdict === 'few_examples' ? they?.value ?? null : null,
    other: y?.kind === 'self' ? y.value : null,
  };
}

const RANK: Record<PartState, number> = { work: 0, well: 1, same: 2, unknown: 3 };

/** Whether there is something to say about this part: a clear gap to the players he faces, or a real change of the latest month. */
export const standsOut = (p: Pick<PartOfGame, 'state' | 'changes'>): boolean => p.state === 'work' || p.state === 'well' || p.changes.length > 0;

/** `mine`: with its verdicts (eval/verdict.ts withVerdicts). `peers`: the players he faced; null while they are worked out. */
export function partsReport(d: {
  mine: Matrix; peers: Matrix | null; spots: SpotLeak[]; lost: LossReport; months: Partial<Record<MonthlySpeed, MonthSummary | null>>;
}): PartsReport {
  const skills = new Map(allSkills(d.mine).map((s) => [s.id, s]));
  const theirs = new Map(d.peers ? allSkills(d.peers).map((s) => [s.id, s]) : []);
  const changes: PartChange[] = (['rapid', 'blitz'] as const).flatMap((speed) => {
    const m = d.months[speed];
    return m ? [...m.main, ...m.spots].filter((x) => x.verdict).map((item) => ({ speed, month: m.month, item })) : [];
  });
  const changed = (ids: string[]) => changes.filter((c) => ids.includes(c.item.id));

  const decided = new Map<string, number>();
  for (const x of d.lost.decided) {
    const id = x.why.decider?.spot;
    if (id) decided.set(id, (decided.get(id) ?? 0) + 1);
  }
  const all = d.spots.map((leak): Cost => ({ leak, decided: decided.get(leak.spot) ?? 0, changes: changed([`spot:${leak.spot}`]) }));
  const costs = all.filter((c) => c.leak.info.named).slice(0, COSTS_SHOWN);

  const parts = PARTS.flatMap((def): { part: PartOfGame; strength: number }[] => {
    const of = [def.main, ...(def.more ?? [])].flatMap((id) => skills.get(id) ?? []);
    if (!of.length) return [];
    // the row shows the number that explains its word: a number clearly behind counts before the main one
    const behind = of.filter((s) => s.verdict === 'needs_work').sort((a, b) => verdictStrength(a) - verdictStrength(b));
    const shown = of[0].verdict === 'needs_work' ? of[0] : behind[0] ?? of[0];
    const number = (s: SkillScore) => numberOf(s, theirs.get(s.id));
    return [{
      strength: verdictStrength(shown),
      part: {
        id: def.id, name: def.name, phrase: def.phrase, state: stateOf(shown), main: number(shown), more: of.filter((s) => s !== shown).map(number),
        mistakes: all.filter((c) => def.spots?.includes(c.leak.spot) && !costs.includes(c)), changes: changed(def.months ?? []),
      },
    }];
  });
  const well = parts.filter((p) => p.part.state === 'well').sort((a, b) => b.strength - a.strength).slice(0, WELL_SHOWN).map((p) => p.part);
  const rest = parts.map((p) => p.part).filter((p) => !well.includes(p)).sort((a, b) => RANK[a.state] - RANK[b.state]);
  return {
    games: d.mine.gamesUsed, compared: !!d.peers, well, rest, costs,
    whole: { you: d.mine.headline, they: d.peers?.headline ?? null, changes: changed(['score', 'accuracy', 'blunders', 'mistakes']) },
    months: d.months, changes,
  };
}

/** The page and the coach ask for the same report moments apart, and it takes a while to count: the last one is kept this long. */
const KEPT_MS = 10 * 60_000;
let last: { games: GameRecord[]; analyses: Record<string, GameAnalysis>; now: number; book?: Book | null; report: PartsReport } | null = null;

/** The last report when it is still the one for these games; else null. Saved games are replaced, never changed in place (store/useApp.ts). */
export function keptParts(games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number, book?: Book | null): PartsReport | null {
  return last && last.games === games && last.analyses === analyses && last.book === book && Math.abs(last.now - now) < KEPT_MS ? last.report : null;
}

/**
 * The report from his saved games: blitz and rapid together, as every number of the Overview. Counted in steps, so that a page
 * can draw and answer between them: all in one piece it holds the browser for a fifth of a second (ui/evaluation/useParts.ts).
 */
export function* partsInSteps(games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number, book?: Book | null): Generator<void, PartsReport> {
  const kept = keptParts(games, analyses, now, book);
  if (kept) return kept;
  const speed = 'all' as const;
  const peers = peersMatrix(games, analyses, speed, book).matrix;
  yield;
  const mine = withVerdicts(computeMatrix(games, analyses, { speed, book }), peers);
  yield;
  const rapid = monthSummary(games, analyses, 'rapid', now, book);
  yield;
  const blitz = monthSummary(games, analyses, 'blitz', now, book);
  yield;
  const report = partsReport({
    mine, peers, months: { rapid, blitz },
    spots: recentSpots(games, analyses, { speed }),
    lost: lossReport(games, analyses, { speed, from: monthsBack(now, 3) }),
  });
  last = { games, analyses, now, book, report };
  return report;
}

/** The same report at once. */
export function myParts(games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number, book?: Book | null): PartsReport {
  const steps = partsInSteps(games, analyses, now, book);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
