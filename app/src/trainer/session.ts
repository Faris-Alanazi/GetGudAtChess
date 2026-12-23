// One sitting, planned in one go: which items, in which order, and why each of them is there. Pure: everything it needs is
// handed in, it saves nothing, and the same number of done items always gives the same item. Here are the trainings he picks
// himself; the mixed questions of today's 30 minutes are in mixed.ts, and what there is to ask in slots.ts.
import type { Drill, SpotId } from '../contracts/types';
import { rushRating, rushStart } from '../rush/picker';
import type { FocusKey } from '../rush/types';
import { isUnsafe, MIRROR, SEARCH_IN, spotsOf } from './ideas';
import { practiceRating } from './level';
import { mixed } from './mixed';
import { orderKinds } from './order';
import { AIMS_NOW, collection, comesBack, lookSlot, newOwn, newPuzzles, newRounds, ownSlot, safeSlot, type Slot, type Sources } from './slots';
import type { DoneItem, Session, TrainerItem, TrainerMode } from './types';

const TEN = 10;
/** Ten puzzles of the collection begin with the missed ones that are due: this many at most, so most of them are new. */
const MISSED_FIRST = 3;
/** In a rush on a weak spot, this part of the puzzles trains it. */
const RUSH_AIMED = 0.6;

/** A session of a known length. */
function fixed(mode: TrainerMode, aims: FocusKey[], slots: Slot[]): Session {
  const made: (TrainerItem | null)[] = [];
  return {
    mode, aims, total: slots.length,
    next(done: DoneItem[]) {
      while (made.length <= done.length && made.length < slots.length) made.push(slots[made.length].make());
      return made[done.length] ?? null;
    },
  };
}

/** Where the ten items on a weak spot come from, in turn: a move that was not safe is trained by safe rounds and his own positions. */
const TURNS = {
  unsafe: ['safe', 'own', 'safe'],
  chance: ['fresh', 'own', 'fresh'],
  better: ['own', 'fresh', 'own'],
} as const;

function aimAt(src: Sources, aims: FocusKey[]): Session {
  const spots = spotsOf(aims);
  const from = collection(src);
  const back = comesBack(src);
  const lines = spots.map((spot) => ({
    spot,
    own: [
      ...back.filter((b) => b.own && b.spot === spot),
      ...newOwn(src, [spot]).filter((o) => o.drill.spot === spot).map((o) => ownSlot(o, 'aim')),
    ] as Slot[],
    safe: isUnsafe(spot)
      ? [...back.filter((b) => b.kind === 'safe' && b.spot === spot), ...newRounds(src, TEN, [spot], true).map((r) => safeSlot(r, 'aim'))] as Slot[]
      : [],
    fresh: SEARCH_IN[spot] && src.pool.length ? TEN : 0,
    turns: isUnsafe(spot) ? TURNS.unsafe : spot.startsWith('chance.') ? TURNS.chance : TURNS.better,
    n: 0,
  }));
  const slots: Slot[] = [];
  const take = (line: (typeof lines)[number]): Slot | null => {
    const first = line.turns[line.n % 3];
    for (const k of [first, 'safe', 'own', 'fresh'] as const) {
      if (k === 'fresh' && line.fresh > 0) {
        line.fresh--;
        return { kind: 'puzzle', make: () => from(practiceRating(src.level.rating, src.rng), [line.spot]) };
      }
      if (k !== 'fresh' && line[k].length) return line[k].shift()!;
    }
    return null;
  };
  let empty = 0;
  for (let i = 0; slots.length < TEN && empty < lines.length; i++) {
    const line = lines[i % lines.length];
    const slot = take(line);
    line.n++;
    if (slot) { slots.push(slot); empty = 0; } else empty++;
  }
  // nothing left there: the same tricks from the winning side, then any puzzle at his level. They do not claim to train the spot.
  const mirrored = [...new Set(spots.map((s) => MIRROR[s]).filter((s): s is SpotId => !!s))];
  while (slots.length < TEN && src.pool.length) {
    slots.push({
      kind: 'puzzle',
      make: () => {
        const item = from(practiceRating(src.level.rating, src.rng), mirrored);
        return item && { kind: 'puzzle', id: item.id, why: 'level', puzzle: item.puzzle };
      },
    });
  }
  const queue = { puzzle: slots.filter((s) => s.kind === 'puzzle'), safe: slots.filter((s) => s.kind === 'safe'), look: [] as Slot[] };
  const order = orderKinds({ puzzle: queue.puzzle.length, safe: queue.safe.length, look: 0 });
  return fixed('aim', aims, order.map((k) => queue[k].shift()!));
}

function mistakes(src: Sources, aims: FocusKey[]): Session {
  const spots = spotsOf(aims);
  const wanted = (d: Drill) => !aims.length || (!!d.spot && spots.includes(d.spot)) || aims.includes(d.cause);
  const now = spots.length ? spots : src.aims.slice(0, AIMS_NOW);
  const slots: Slot[] = [
    ...comesBack(src).filter((b) => b.own && wanted(b.own)),
    ...newOwn(src, now).filter((o) => wanted(o.drill)).map((o) => ownSlot(o, o.drill.spot && now.includes(o.drill.spot) ? 'aim' : 'level')),
  ];
  return fixed('mistakes', aims, slots.slice(0, TEN));
}

/** Only the collection: his own positions are "My mistakes". */
function puzzles(src: Sources): Session {
  const missed = comesBack(src).filter((b) => b.kind === 'puzzle' && !b.own).slice(0, MISSED_FIRST);
  const freshSlot = newPuzzles(src);
  const fresh = Array.from({ length: src.pool.length ? TEN - missed.length : 0 }, () => freshSlot());
  return fixed('puzzles', [], [...missed, ...fresh]);
}

function safeOrNot(src: Sources, aims: FocusKey[]): Session {
  const spots = spotsOf(aims);
  const now = spots.length ? spots : src.aims.slice(0, AIMS_NOW);
  const back = comesBack(src).filter((b) => b.kind === 'safe').slice(0, TEN / 2);
  const fresh = newRounds(src, TEN - back.length, now).map((r) => safeSlot(r, r.spot && now.includes(r.spot) ? 'aim' : 'level'));
  return fixed('safe', aims, [...back, ...fresh]);
}

function rush(src: Sources, aims: FocusKey[]): Session {
  const spots = [...new Set(spotsOf(aims).map((s) => (SEARCH_IN[s] ? s : MIRROR[s])).filter((s): s is SpotId => !!s))];
  const start = rushStart(src.level.rating);
  const from = collection(src, false);
  const made = new Map<number, TrainerItem | null>();
  return {
    mode: 'rush', aims, total: null,
    next(done) {
      if (!made.has(done.length)) {
        const target = rushRating(start, done.filter((d) => d.result.ok).length);
        const at = Math.floor(src.rng() * spots.length);
        made.set(done.length, from(target, spots.length && src.rng() < RUSH_AIMED ? [...spots.slice(at), ...spots.slice(0, at)] : []));
      }
      return made.get(done.length)!;
    },
  };
}

export function planSession(mode: TrainerMode, src: Sources, opts: { aims?: FocusKey[] } = {}): Session {
  const aims = opts.aims ?? [];
  switch (mode) {
    case 'today': return mixed(src);
    case 'aim': return aimAt(src, aims.length ? aims : src.aims.slice(0, AIMS_NOW));
    case 'mistakes': return mistakes(src, aims);
    case 'puzzles': return puzzles(src);
    case 'safe': return safeOrNot(src, aims);
    case 'look': return fixed('look', [], src.looks('stretch').map(lookSlot));
    case 'rush': return rush(src, aims);
  }
}
