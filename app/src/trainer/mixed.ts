// The mixed questions of today's 30 minutes: safe or not, his own mistakes, puzzles and board vision, in turn. They go on
// round after round for as long as the day has minutes for them (the screen ends them). Every round of ten has its share of
// each; within a kind, what comes back today is first, but half of a round is always new. No moment of a game is asked
// twice on the same day, in no form.
import { isUnsafe } from './ideas';
import { orderKinds, spread } from './order';
import { AIMS_NOW, comesBack, inTurn, lookSlot, newOwn, newPuzzles, newRounds, ownSlot, safeSlot, type OwnPosition, type Slot, type Sources } from './slots';
import type { Session, TrainerItem } from './types';

/** A round, without its puzzles: they are the rest. `safeAimed`: when most of his weak spots are moves that were not safe. */
export const ROUND = { total: 10, safe: 3, safeAimed: 4, mistakes: 3, look: 1 } as const;
/** So many of each kind may come back from before. */
const BACK = { safe: 2, mistakes: 2, puzzles: 1 };
/** Looks are picked ahead, so many at a time, each from another game: one a round. */
const LOOKS = 4;

/** The moment of a game an item is about ("own:<game>:<ply>", "safe:..", "look:.."); null for a puzzle of the collection. */
function momentOf(id: string): { game: string; ply: number } | null {
  const m = /^(?:own|safe|look):(.+):(\d+)$/.exec(id);
  return m && { game: m[1], ply: Number(m[2]) };
}

export function mixed(src: Sources): Session {
  const spots = src.aims.slice(0, AIMS_NOW);
  const safeShare = spots.filter(isUnsafe).length * 2 >= Math.max(1, spots.length) ? ROUND.safeAimed : ROUND.safe;
  /** What he has had, growing with what is planned here, and the moments of his games among today's. */
  const seen = new Set([...src.seen, ...src.today]);
  const moments = [...src.today].flatMap((id) => momentOf(id) ?? []);
  const from: Sources = { ...src, seen };
  const isFree = (id: string) => {
    const at = momentOf(id);
    // the position a move later is the same one to him
    return !at || !moments.some((m) => m.game === at.game && Math.abs(m.ply - at.ply) <= 1);
  };
  /** Takes the first `n` of a list that are not about a moment he has seen today. */
  function take<T>(list: T[], n: number, idOf: (x: T) => string): T[] {
    const out: T[] = [];
    while (out.length < n && list.length) {
      const x = list.shift()!;
      const id = idOf(x);
      if (!isFree(id)) continue;
      seen.add(id);
      const at = momentOf(id);
      if (at) moments.push(at);
      out.push(x);
    }
    return out;
  }

  const due = comesBack(src);
  const back = {
    safe: due.filter((b) => b.kind === 'safe'), mistakes: due.filter((b) => b.own), puzzles: due.filter((b) => b.kind === 'puzzle' && !b.own),
  };
  const again = (kind: keyof typeof back, n: number): Slot[] => take(back[kind], n, (b) => b.id);

  const aimed = (o: OwnPosition) => !!o.drill.spot && spots.includes(o.drill.spot);
  const unpractised = newOwn(src, spots);
  // a calm move that was only a little weaker has no answer he could find
  const others = unpractised.filter((o) => !aimed(o) && !o.drill.spot?.startsWith('better.'));
  const mine = [...inTurn(unpractised.filter(aimed)), ...others];
  let looks = src.looks(LOOKS);
  let moreLooks = true;
  const puzzle = newPuzzles(from);
  const fresh = {
    // twice as many are drawn, for those that fall away
    safe: (n: number) => take(newRounds({ ...from, rounds: src.rounds.filter((r) => isFree(r.id)) }, 2 * n, spots), n, (r) => r.id)
      .map((r) => safeSlot(r, r.spot && spots.includes(r.spot) ? 'aim' : 'level')),
    mistakes: (n: number) => take(mine, n, (o) => `own:${o.drill.id}`).map((o) => ownSlot(o, aimed(o) ? 'aim' : 'level')),
    puzzles: (n: number) => Array.from({ length: src.pool.length ? n : 0 }, () => puzzle()),
  };
  function look(n: number): Slot[] {
    const out = take(looks, n, (l) => l.id);
    if (out.length < n && moreLooks) {
      // used up: a quick day has more rounds than were picked ahead
      looks = src.looks(LOOKS);
      out.push(...take(looks, n - out.length, (l) => l.id));
      moreLooks = out.length > 0;
    }
    return out.map(lookSlot);
  }
  /** `n` of a kind: what comes back, then new ones, then more of what comes back. */
  function some(kind: keyof typeof back, n: number): Slot[] {
    const out = again(kind, Math.min(n, BACK[kind]));
    out.push(...fresh[kind](Math.max(0, n - out.length)));
    out.push(...again(kind, n - out.length));
    return out;
  }

  // the very first question of the day is an easy one
  let first = !src.today.size && src.pool.length > 0;
  function round(): Slot[] {
    const easy = first ? [puzzle(true)] : [];
    first = false;
    const has = { safe: some('safe', safeShare), mistakes: some('mistakes', ROUND.mistakes), puzzles: [] as Slot[], look: look(ROUND.look) };
    const room = () => ROUND.total - easy.length - Object.values(has).reduce((n, list) => n + list.length, 0);
    has.puzzles.push(...some('puzzles', room()));
    // no collection: more of what there is
    has.mistakes.push(...some('mistakes', room()));
    has.safe.push(...some('safe', room()));
    has.look.push(...look(room()));
    const find = [...easy, ...spread({ mistakes: has.mistakes.length, puzzles: has.puzzles.length }).map((k) => has[k].shift()!)];
    const lines = { puzzle: find, safe: has.safe, look: has.look };
    return orderKinds({ puzzle: find.length, safe: has.safe.length, look: has.look.length }).map((k) => lines[k].shift()!);
  }

  const made: TrainerItem[] = [];
  let queue: Slot[] = [];
  return {
    mode: 'today', aims: spots, total: null,
    next(done) {
      // a slot that cannot be made (no puzzle near his level is left) is passed over; a whole round of them is the end
      for (let missed = 0; made.length <= done.length;) {
        if (!queue.length) queue = missed < ROUND.total ? round() : [];
        const slot = queue.shift();
        if (!slot) return null;
        const item = slot.make();
        if (item) { made.push(item); missed = 0; } else missed++;
      }
      return made[done.length];
    },
  };
}
