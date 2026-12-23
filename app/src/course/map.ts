// "What people play against you" on the Openings page: what he really meets at the board, how he scores there, and which
// opening of the course would help him most now. With White: what Black answers to his first move. With Black: what White
// opens with. Read from the text of his games' first moves only (a few milliseconds for hundreds of games), each time a
// page asks.
import type { Color, GameRecord } from '../contracts/types';
import { firstMoves, meets } from './stats';
import type { OpeningDef } from './types';

/** Fewer games than this say little: the page says so. */
export const FEW = 20;
/** The last twelve months are read when they hold at least this many games with a colour, else every game. */
const ENOUGH = 40;
const YEAR = 365 * 86_400_000;
/** A move met less often than this goes to the last row, unless an opening of the course starts with it. */
const RARE = 0.05;
/** A score is pulled towards his usual one as if he had played this many more games: two lost games prove nothing. */
const PRIOR = 10;
/** And a score this near to his usual one (3 points of 100) is as usual. */
const NOISE = 0.03;

/** The other side's first move that an opening answers: Black's for a White opening, White's for a Black one. */
export const metMove = (o: OpeningDef): string => o.reached[o.side === 'white' ? 1 : 0];
/** His own next move in the opening, right after that. */
const ownNext = (o: OpeningDef): string | undefined => o.reached[o.side === 'white' ? 2 : 1];

export interface MapRow {
  /** The move he meets. */
  san: string;
  games: number;
  /** Of the games of the map, 0 to 1. */
  share: number;
  /** His score in them, 0 to 1 with a draw as half; null without games. */
  score: number | null;
  /** The openings of the course against it, the ones that start with his usual answer first. */
  openings: OpeningDef[];
}

export interface OpeningMap {
  side: Color;
  /** With White: the first move of his the map is about ("e4"). With Black: null. */
  first: string | null;
  games: number;
  /** Only the last twelve months were read. */
  recent: boolean;
  /** His score in all games of the map. */
  score: number | null;
  rows: MapRow[];
  /** Everything met rarely that no opening of the course starts with, together. */
  others: { games: number; share: number; score: number; sans: string[] } | null;
}

const points = (g: GameRecord) => (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0);
const mean = (list: GameRecord[]): number | null => (list.length ? list.reduce((s, g) => s + points(g), 0) / list.length : null);

export function openingMap(all: GameRecord[], side: Color, openings: OpeningDef[], now: number): OpeningMap {
  const mine = openings.filter((o) => o.side === side);
  const first = side === 'white' ? (mine[0]?.reached[0] ?? 'e4') : null;
  let read = all.filter((g) => meets(g, side)).map((g) => ({ g, moves: firstMoves(g.pgn, 3) }));
  if (first) read = read.filter((x) => x.moves[0] === first);
  const lately = read.filter((x) => x.g.playedAt >= now - YEAR);
  const recent = lately.length >= ENOUGH && lately.length < read.length;
  if (recent) read = lately;

  const at = first ? 1 : 0;
  const met = new Map<string, { list: GameRecord[]; own: Map<string, number> }>();
  let n = 0;
  for (const { g, moves } of read) {
    const san = moves[at];
    if (!san) continue;
    n++;
    let m = met.get(san);
    if (!m) met.set(san, (m = { list: [], own: new Map() }));
    m.list.push(g);
    const own = moves[at + 1];
    if (own) m.own.set(own, (m.own.get(own) ?? 0) + 1);
  }

  const rows: MapRow[] = [];
  const rare: { san: string; list: GameRecord[] }[] = [];
  for (const san of new Set([...met.keys(), ...mine.map(metMove)])) {
    const m = met.get(san);
    const list = m?.list ?? [];
    const usual = (o: OpeningDef) => m?.own.get(ownNext(o) ?? '') ?? 0;
    const own = mine.filter((o) => metMove(o) === san);
    const against = [...own, ...mine.filter((o) => o.alsoAgainst?.includes(san))]
      .map((o, i) => ({ o, i }))
      .sort((a, b) => Number(b.o.main) - Number(a.o.main) || usual(b.o) - usual(a.o) || a.i - b.i)
      .map((x) => x.o);
    if (!own.length && list.length < n * RARE) rare.push({ san, list });
    else rows.push({ san, games: list.length, share: n ? list.length / n : 0, score: mean(list), openings: against });
  }
  rows.sort((a, b) => b.games - a.games);
  rare.sort((a, b) => b.list.length - a.list.length);
  const rest = rare.flatMap((r) => r.list);
  return {
    side, first, games: n, recent,
    score: mean([...met.values()].flatMap((m) => m.list)),
    rows,
    others: rest.length ? { games: rest.length, share: rest.length / n, score: mean(rest)!, sans: rare.map((r) => r.san) } : null,
  };
}

/** How far he is with an opening: it is new to him, he has begun it (or plays it), or he has learned every line. */
export type Known = 'none' | 'some' | 'all';

/** His opening against the move of a row: the one he has, else the first the course has. Null: it has none. */
export function answerTo(r: MapRow, know: (o: OpeningDef) => Known): { opening: OpeningDef; known: Known } | null {
  const opening = r.openings.find((o) => know(o) !== 'none') ?? r.openings[0];
  return opening ? { opening, known: know(opening) } : null;
}

export interface MapPick {
  opening: OpeningDef;
  /** 'some': he has it already, with lines left to learn. */
  known: 'none' | 'some';
  side: Color;
  /** The move it answers, how often he meets it with that colour, and how he does there and usually. */
  san: string;
  games: number;
  share: number;
  score: number;
  usual: number;
  /** He scores below his usual there (false: it is only a move he has nothing for yet). */
  worse: boolean;
  /** Few games: it may change. */
  few: boolean;
}

/**
 * The opening that would help him most now: where how often he meets a move, times how far his score there is below his
 * usual, is largest, and he has not learned every line against it. When nothing goes below his usual: the move he meets
 * most and has nothing for yet. Null: nothing stands out.
 */
export function pickOpening(maps: OpeningMap[], know: (o: OpeningDef) => Known): MapPick | null {
  const total = maps.reduce((s, m) => s + m.games, 0);
  const open = maps.flatMap((m) => m.rows.flatMap((r) => {
    const a = answerTo(r, know);
    if (!r.games || !a || a.known === 'all') return [];
    const usual = m.score!;
    const steady = (r.score! * r.games + usual * PRIOR) / (r.games + PRIOR);
    const need = usual - steady >= NOISE ? (r.games / total) * (usual - steady) : 0;
    const pick: MapPick = { opening: a.opening, known: a.known, side: m.side, san: r.san, games: r.games, share: r.share, score: r.score!, usual, worse: need > 0, few: r.games < FEW };
    return [{ pick, need }];
  })).filter((x) => x.need > 0 || x.pick.known === 'none');
  if (!open.length) return null;
  return open.reduce((a, b) => (b.need > a.need || (b.need === a.need && b.pick.games > a.pick.games) ? b : a)).pick;
}
