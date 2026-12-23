// What can be asked, and where it comes from: what comes back today, safe rounds he has not had, positions of his own he
// never practised, puzzles of the collection. The sessions are put together from these (session.ts, mixed.ts). Pure:
// everything it needs is handed in (index.ts gathers it), and nothing is saved here.
import type { Drill, SpotId } from '../contracts/types';
import { orderDueDrills } from '../core/drills';
import { ownPuzzle } from '../rush/own';
import type { RushPuzzle } from '../rush/types';
import { SEARCH_IN } from './ideas';
import { practiceRating } from './level';
import { dueOrder } from './memory';
import { levelShift, pickPuzzle } from './pick';
import type { ItemWhy, Level, LookItem, PuzzleItem, SafeRound, ThemeLevel, TrainerCard, TrainerItem } from './types';

/** One of his own mistake positions that can be practised (core/drills.ts checkedDrills), with what the move cost in the game. */
export interface OwnPosition { drill: Drill; cost: number; playedAt: number }

export interface Sources {
  now: number;
  rng: () => number;
  level: Level;
  themes: ThemeLevel[];
  /** The puzzle collection, and one of its puzzles by id. */
  pool: RushPuzzle[];
  puzzle: (id: string) => RushPuzzle | undefined;
  own: OwnPosition[];
  /** Every safe round the engine is certain of. */
  rounds: SafeRound[];
  cards: TrainerCard[];
  /** Everything he has ever been asked (item ids). */
  seen: ReadonlySet<string>;
  /** What he was asked today, in any training: none of it is asked again today. */
  today: ReadonlySet<string>;
  /** His weak spots now, the costliest first. */
  aims: SpotId[];
  looks: (n: number | 'stretch') => LookItem[];
}

/** How many of his weak spots a session aims at when he chose none. */
export const AIMS_NOW = 3;
/** The easy start: this much under his level (about 91% right). */
const EASY_UNDER = 400;

/** An item that is only made when it is his turn (a puzzle is looked for then, which takes a few ms). */
export interface Slot { kind: TrainerItem['kind']; make: () => TrainerItem | null }
/** Something that can come back: a card, or one of his own positions. */
export interface Back extends Slot { id: string; box: number; dueAt: number; spot?: SpotId; own?: Drill }

const withSpot = (spot: SpotId | undefined) => (spot ? { spot } : {});

export function ownSlot(o: OwnPosition, why: ItemWhy): Slot {
  return {
    kind: 'puzzle',
    make: () => {
      const puzzle = ownPuzzle(o.drill);
      return puzzle && { kind: 'puzzle', id: puzzle.id, why, puzzle, ...withSpot(o.drill.spot) };
    },
  };
}
export const safeSlot = (round: SafeRound, why: ItemWhy): Slot => ({ kind: 'safe', make: () => ({ kind: 'safe', id: round.id, why, round, ...withSpot(round.spot) }) });
export const lookSlot = (item: LookItem): Slot => ({ kind: 'look', make: () => item });

/**
 * What comes back today, the most useful first: missed puzzles and safe rounds, and his own positions by their own schedule.
 * What he missed late last evening is due after midnight; for him that is still the same day, so it waits.
 */
export function comesBack(src: Sources): Back[] {
  const rounds = new Map(src.rounds.map((r) => [r.id, r]));
  const all: Back[] = [];
  for (const c of src.cards) {
    const { id, box, dueAt } = c;
    if (c.kind === 'safe') {
      const round = rounds.get(id);
      if (round) all.push({ id, box, dueAt, spot: round.spot, ...safeSlot(round, 'again') });
    } else {
      const puzzle = src.puzzle(id);
      if (puzzle) all.push({ id, box, dueAt, kind: 'puzzle', make: () => ({ kind: 'puzzle', id, why: 'again', puzzle }) });
    }
  }
  for (const o of src.own) {
    const d = o.drill;
    if (d.attempts > 0) all.push({ id: `own:${d.id}`, box: d.box, dueAt: d.dueAt, spot: d.spot, own: d, ...ownSlot(o, 'again') });
  }
  return dueOrder(all.filter((b) => !src.today.has(b.id)), src.now);
}

/**
 * New safe rounds, those that train `spots` first. For each one a draw decides whether the answer is "safe", from a bag
 * with as many of each and twice as many as are drawn: about half of them are, and counting does not give the last ones away.
 */
export function newRounds(src: Sources, n: number, spots: SpotId[], only = false): SafeRound[] {
  const aimed = (r: SafeRound) => !!r.spot && spots.includes(r.spot);
  const bag = (safe: boolean) => src.rounds
    .filter((r) => r.safe === safe && !src.seen.has(r.id) && (!only || aimed(r)))
    .map((r) => ({ r, at: (aimed(r) ? 0 : 1) + src.rng() }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.r);
  const bags = [bag(false), bag(true)];
  const left = [n, n];
  const out: SafeRound[] = [];
  while (out.length < n && (bags[0].length || bags[1].length)) {
    let k = src.rng() * (left[0] + left[1]) < left[0] ? 0 : 1;
    if (!bags[k].length) k = 1 - k;
    left[k] = Math.max(0, left[k] - 1);
    out.push(bags[k].shift()!);
  }
  return out;
}

/** His own positions he never practised: the wanted spots first, then the costliest, then the newest. */
export function newOwn(src: Sources, spots: SpotId[]): OwnPosition[] {
  const by = new Map(src.own.map((o) => [o.drill.id, o]));
  return orderDueDrills(src.own.filter((o) => o.drill.attempts === 0).map((o) => o.drill), {
    topCauses: [], topSpots: spots, costOf: (d) => by.get(d.id)!.cost, playedAt: (d) => by.get(d.id)!.playedAt,
  }).map((d) => by.get(d.id)!);
}

/** One of each spot in turn: the first of every spot, then the second of every spot, ... */
export function inTurn(list: OwnPosition[]): OwnPosition[] {
  const count = new Map<string, number>();
  return list.map((o, i) => {
    const n = count.get(o.drill.spot ?? '') ?? 0;
    count.set(o.drill.spot ?? '', n + 1);
    return { o, n, i };
  }).sort((a, b) => a.n - b.n || a.i - b.i).map((x) => x.o);
}

/** The puzzles of the collection for this session: never one twice, never one he has had. */
export function collection(src: Sources, byKind = true) {
  const taken = new Set<string>();
  const shift = byKind ? levelShift(src.level, src.themes) : undefined;
  const skip = (id: string) => taken.has(id) || src.seen.has(id);
  return (target: number, spots: SpotId[] = []): PuzzleItem | null => {
    const got = (spots.length ? pickPuzzle(src.pool, { target, skip, shift, spots }, src.rng) : null) ?? pickPuzzle(src.pool, { target, skip, shift }, src.rng);
    if (!got) return null;
    taken.add(got.puzzle.id);
    return { kind: 'puzzle', id: got.puzzle.id, why: got.spot ? 'aim' : 'level', puzzle: got.puzzle, ...withSpot(got.spot) };
  };
}

/**
 * New puzzles of the collection, one slot after the other: at his level, every second one on a weak spot the collection can
 * train. `easy`: well under his level, to begin with.
 */
export function newPuzzles(src: Sources): (easy?: boolean) => Slot {
  const from = collection(src);
  const trainable = src.aims.slice(0, AIMS_NOW).filter((s) => SEARCH_IN[s]);
  let n = 0;
  return (easy = false) => {
    const k = n++;
    const at = (k >> 1) % Math.max(1, trainable.length);
    const wanted = !easy && k % 2 === 1 ? [...trainable.slice(at), ...trainable.slice(0, at)] : [];
    return { kind: 'puzzle', make: () => from(easy ? src.level.rating - EASY_UNDER : practiceRating(src.level.rating, src.rng), wanted) };
  };
}
