// What a puzzle of the collection really trains, in the words of his weak spots. The collection's own labels are too
// broad for that ("early in the game", "stop their threat"): measured on 6,000 puzzles, only 6 in 10 of those labelled "a free
// piece" win a piece nothing protects. So the solution is named by the same code that names his mistakes (core/why.ts),
// and a puzzle only counts as training for a weak spot when that name fits. One look costs about 2 ms, so a pick
// searches the labels where the idea is found most and stops at the first puzzle that fits.
import { Chess } from 'chess.js';
import type { LeakCause, SpotId } from '../contracts/types';
import { load, nullMoveFen } from '../core/board';
import { winningTakes } from '../core/trade';
import { explainMove, type WinHow } from '../core/why';
import type { FocusKey, RushPuzzle, RushTheme } from '../rush/types';

const HOW: Record<WinHow, SpotId> = {
  free_piece: 'chance.free_piece', worth_more: 'chance.trade', trade: 'chance.trade', fork: 'chance.fork',
  check_then_take: 'chance.check', attack: 'chance.attack', later: 'chance.later',
};

/** The labels to search for each idea, the richest first (how often the idea is there: 100% down to about 8%). */
export const SEARCH_IN: Partial<Record<SpotId, RushTheme[]>> = {
  'chance.mate': ['mate1', 'mate2', 'backRank'],
  'chance.free_piece': ['hanging', 'defence'],
  'chance.trade': ['discovered', 'removeDefender', 'opening', 'pin', 'fork'],
  'chance.fork': ['fork'],
  'chance.check': ['skewer', 'discovered', 'removeDefender'],
  'chance.attack': ['trapped', 'pin'],
  'chance.wrong_piece': ['opening', 'hanging', 'removeDefender'],
  'chance.later': ['trapped', 'quiet', 'promotion', 'defence'],
  'threat.ignored': ['trapped', 'pin', 'quiet', 'defence'],
  // weaker moves with nothing won or lost at once: the label is all there is to go by
  'better.opening': ['opening'],
  'better.endgame': ['endgame', 'promotion'],
  'better.winning': ['endgame', 'mate2'],
  'better.calm': ['quiet'],
};

/** A move that was not safe lost to a trick of theirs. The same trick from the winning side is the nearest thing the collection has. */
export const MIRROR: Partial<Record<SpotId, SpotId>> = {
  'safe.mate': 'chance.mate',
  'safe.into_take': 'chance.trade',
  'safe.exposed': 'chance.free_piece',
  'safe.fork': 'chance.fork',
  'safe.check': 'chance.check',
  'safe.trapped': 'chance.attack',
  'safe.guard_taken': 'chance.trade',
  'safe.pawn_through': 'chance.later',
  'safe.later': 'chance.later',
};

/** The move itself was not safe: trained by safe rounds and by his own positions, not by the collection. */
export const isUnsafe = (spot: SpotId): boolean => spot.startsWith('safe.') || spot === 'threat.ignored';

/** The precise weak spots a broad cause stands for (old links, and rush runs from before the spots). */
const OF_CAUSE: Record<LeakCause, SpotId[]> = {
  missed_shot: ['chance.free_piece', 'chance.trade', 'chance.fork', 'chance.check', 'chance.attack', 'chance.mate', 'chance.wrong_piece', 'chance.later'],
  hung_piece: ['safe.into_take', 'safe.exposed'],
  walked_into_tactic: ['safe.fork', 'safe.check', 'safe.trapped', 'safe.guard_taken', 'safe.later'],
  missed_threat: ['threat.ignored'],
  allowed_mate: ['safe.mate'],
  endgame_technique: ['better.endgame', 'safe.pawn_through'],
  opening_slip: ['better.opening'],
  conversion_slip: ['better.winning'],
  quiet_mistake: ['better.calm'],
};
export const spotsOf = (keys: FocusKey[]): SpotId[] => [...new Set(keys.flatMap((k) => (k in OF_CAUSE ? OF_CAUSE[k as LeakCause] : [k as SpotId])))];

const known = new Map<string, SpotId | null>();

/** The idea of the solution, named as if he had played a quiet move instead. Null when nothing is won, or it cannot be played. */
export function ideaOf(p: RushPuzzle): SpotId | null {
  const had = known.get(p.id);
  if (had !== undefined) return had;
  const idea = p.themes.some((t) => t === 'mate1' || t === 'mate2') ? 'chance.mate' : nameOf(p);
  known.set(p.id, idea);
  return idea;
}

function nameOf(p: RushPuzzle): SpotId | null {
  const c = load(p.fen);
  const best = p.solution[0];
  if (!c || !best) return null;
  const quiet = c.moves({ verbose: true }).find((m) => !m.captured && !m.promotion && !m.san.includes('+') && m.from + m.to !== best.slice(0, 4));
  if (!quiet) return null;
  const why = explainMove({ fenBefore: p.fen, uci: quiet.from + quiet.to, bestLine: p.solution, mine: true });
  if (why?.kind === 'missed_mate') return 'chance.mate';
  return why?.kind === 'missed_win' ? HOW[why.how ?? 'later'] : null;
}

/** The first move takes something another of his pieces could take too: which one is right has to be worked out. */
function twoCanTake(p: RushPuzzle): boolean {
  const c = load(p.fen);
  if (!c) return false;
  const moves = c.moves({ verbose: true });
  const m = moves.find((x) => x.from + x.to + (x.promotion ?? '') === p.solution[0]);
  return !!m?.captured && moves.some((x) => x.captured && x.to === m.to && x.from !== m.from);
}

/** Something of his would be lost, and the calm first move saves all of it. */
function savesAPiece(p: RushPuzzle): boolean {
  const passed = nullMoveFen(p.fen);
  if (!passed || !winningTakes(passed, 2).length) return false;
  try {
    const c = new Chess(p.fen);
    const u = p.solution[0];
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
    return !m.captured && !c.inCheck() && !winningTakes(c.fen(), 2).length;
  } catch {
    return false;
  }
}

/** Does this puzzle really train that weak spot? */
export function trains(p: RushPuzzle, spot: SpotId): boolean {
  if (spot === 'chance.wrong_piece') return twoCanTake(p);
  if (spot === 'threat.ignored') return savesAPiece(p);
  if (spot.startsWith('better.')) return p.themes.some((t) => SEARCH_IN[spot]?.includes(t));
  return ideaOf(p) === spot;
}
