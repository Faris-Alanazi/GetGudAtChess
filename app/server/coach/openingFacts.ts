// An opening for the coach: what the openings course teaches (src/course), how far he is in it, and what he really plays there.
// The coach can walk through it: every answer holds the moves to ask with next. Nothing in it comes from a model.
import type Anthropic from '@anthropic-ai/sdk';
import type { Color, GameRecord, OpeningRow } from '../../src/contracts/types';
import type { Book } from '../../src/core/openings';
import { positionKey } from '../../src/core/openings';
import { departures } from '../../src/course/inGame';
import { OPENINGS } from '../../src/course/lines';
import { namesAlong, treeNames } from '../../src/course/names';
import { begun, shelf } from '../../src/course/shelf';
import { STATS_PLIES, firstMoves, hisMove, mayReach, meets, statsFor, timesPlayed } from '../../src/course/stats';
import { START_FEN, lineState, summarise } from '../../src/course/trainer';
import { myTurn, pathOf, treeOf, type CourseNode } from '../../src/course/tree';
import type { CourseProgress, OpeningDef } from '../../src/course/types';
import { nodesOf, playOut } from '../../src/course/walk';
import { bookFamily, openingsTable } from '../../src/eval/openings';
import type { PlayedMove } from './check';
import { COLORS, findGames, wordsOf, type Saved } from './findGames';
import { moveWords, movesArg, oneOf, strArg, type Input } from './toolKit';

export const GET_OPENING: Anthropic.Beta.BetaTool = {
  name: 'get_opening',
  description: 'An opening as the openings course of this app teaches it: the idea, the plans, the traps, the move to play in a position and why, and what the other side can answer. With it, how far the player is in the course, how their own games in it went, and where they leave it. By its name ("Caro-Kann", "Caro-Kann exchange") or by the moves from the start of the game. To go deeper, ask again with those moves and the next ones. With nothing given: every opening of the course, and what the player plays most.',
  input_schema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The opening or the variation.' },
      moves: { type: 'array', items: { type: 'string' }, description: 'The moves from the start of the game, both sides, in SAN: ["e4","c6","d4","d5"].' },
      color: { type: 'string', enum: [...COLORS], description: 'The color the player has in it, when it matters.' },
    },
    additionalProperties: false,
  },
};

type Progress = Record<string, CourseProgress | undefined>;
export interface OpeningData extends Saved { progress: Progress }

/** The longest line of the course has 22 moves; a trap goes on a little. */
const MOST_MOVES = 40;
/** How many places are named where he leaves the course, and in how many of his latest games they are counted. */
const PLACES = 3;
const LATEST = 20;

const moveOut = (n: Pick<CourseNode, 'san' | 'idea'>) => ({ ...moveWords(n.san), ...(n.idea ? { because: n.idea } : {}) });

const names = new Map<string, { book: Book; of: Map<CourseNode, string | undefined> }>();
function namesOf(o: OpeningDef, book: Book | null): Map<CourseNode, string | undefined> {
  if (!book) return new Map();
  const kept = names.get(o.id);
  if (kept?.book === book) return kept.of;
  const of = treeNames(book, treeOf(o));
  names.set(o.id, { book, of });
  return of;
}

const startOf = (o: OpeningDef): CourseNode => treeOf(o).byPath.get(o.reached.join(' '))!;

// ---------- one opening ----------

function progressOf(o: OpeningDef, progress: Progress, now: number) {
  const { lines, learned, due } = summarise(o.lines, progress, now);
  return { lines, learned, begun: o.lines.filter((l) => lineState(progress[l.id], now) === 'started').length, to_refresh_now: due };
}

/** The row of Progress that is this opening: its first position has the name the row has. */
function rowOf({ games, analyses, book }: OpeningData, o: OpeningDef): OpeningRow | undefined {
  const name = namesOf(o, book).get(startOf(o));
  if (!name || !wordsOf(o.title).every((w) => wordsOf(name).includes(w))) return undefined;
  return openingsTable(games, analyses, 'all', book).find((r) => r.color === o.side && r.family === name);
}

/** How his games in it went, and where he left it in the latest of them. */
function hisGames(d: OpeningData, o: OpeningDef) {
  const { games } = d, key = positionKey(startOf(o).fen);
  const list = games.filter((g) => {
    if (!meets(g, o.side)) return false;
    const moves = firstMoves(g.pgn, STATS_PLIES);
    return mayReach(moves, o) && playOut(moves).some((s) => positionKey(s.fen) === key);
  });
  if (!list.length) return { games: 0 };
  const count = (r: GameRecord['result']) => list.filter((g) => g.result === r).length;
  const { games: latest, left } = departures(games, o, LATEST);
  // The course asks whether a game came to its first position, Progress under which name the game ends up. Where Progress has
  // the opening he hears its numbers, else every game that began so, and it is said that this is what is counted.
  const row = rowOf(d, o);
  return {
    ...(row ? { games: row.games, won: row.wins, drawn: row.draws, lost: row.losses }
      : { games: list.length, won: count('win'), drawn: count('draw'), lost: count('loss'), these_are: `all his games that began ${o.start}` }),
    ...(left.length ? {
      where_he_leaves_the_course: left.slice(0, PLACES).map((x) => ({
        moves: pathOf(x.node), games: x.games, he_played: x.played, the_course_plays: moveOut(x.course),
      })),
      counted_in: `his latest ${latest} games with it`,
    } : {}),
  };
}

const about = (o: OpeningDef) => ({ in_the_course: true, opening: o.title, he_plays: o.side, starts_with: o.start });

function teaches(o: OpeningDef) {
  return {
    idea: o.idea, why: o.why, careful: o.careful, ...(o.alsoAgainst ? { the_same_set_up_against: o.alsoAgainst } : {}),
    plans: (o.plans ?? []).map(({ title, text, moves }) => ({ title, text, moves })),
    traps: (o.traps ?? []).map((t) => ({
      title: t.title, text: t.text,
      whose: t.whose === 'yours' ? 'they make the mistake, and he punishes it' : 'he makes the mistake, so he must know it',
      moves: t.moves.map((m) => m.san), the_mistake: { move_number: Math.ceil(t.mistake / 2), ...moveWords(t.moves[t.mistake - 1].san) },
    })),
  };
}

/** One place in it: whose turn it is, the move of the course, and what the others can do. */
function placeOut({ games, book }: OpeningData, o: OpeningDef, node: CourseNode) {
  const tree = treeOf(o), stats = statsFor(games, o), name = namesOf(o, book).get(node);
  const his = myTurn(tree, node), mine = his ? node.children[0] : undefined;
  const here = his ? hisMove(stats, node) : null;
  const theirs = (his ? mine : node)?.children ?? [];
  const goesOn: ReturnType<typeof moveOut>[] = [];
  for (let n = node.children[0]; n; n = n.children[0]) goesOn.push(moveOut(n));
  return {
    moves: pathOf(node), ...(name ? { name } : {}), fen: node.fen, whose_turn: his ? 'his' : 'theirs',
    ...(node.children.length ? {} : { note: 'The course ends here.' }),
    ...(mine ? { the_course_plays: moveOut(mine) } : {}),
    ...(here?.n ? { in_his_games: { games: here.n, ...(here.top ? { he_played_most: { san: here.top.san, games: here.top.k } } : {}), he_played_the_course_move: here.course } } : {}),
    ...(theirs.length ? {
      their_moves: theirs.map((n) => {
        const met = timesPlayed(stats, n);
        return {
          ...moveOut(n), ...(n.also.length ? { the_same_against: n.also } : {}), ...(met ? { in_his_games: met } : {}),
          ...(n.children[0] ? { he_plays: moveOut(n.children[0]) } : {}),
        };
      }),
    } : {}),
    ...(goesOn.length ? { goes_on: goesOn } : {}),
  };
}

// ---------- which one he means ----------

interface Place { o: OpeningDef; node: CourseNode; whole: boolean }

/** His own openings first: the two he plays, those he has begun, then the others. */
function inOrder(progress: Progress, side?: Color): OpeningDef[] {
  const first = shelf(OPENINGS, progress);
  return [...first, ...OPENINGS.filter((o) => !first.includes(o))].filter((o) => !side || o.side === side);
}

let families: { book: Book; names: string[] } | null = null;
/**
 * Does the name of a position say what he asked for? Every word of his is in it, and an opening in its own right is not taken
 * for a variation that is only called the same: "the Dutch" is the Dutch Defense, not the Dutch Variation of the Slav.
 */
function meant(book: Book, words: string[]): (name: string) => boolean {
  if (families?.book !== book) families = { book, names: [...new Set(book.names.map(([, n]) => bookFamily(n)))] };
  const all = (text: string) => { const w = wordsOf(text); return words.every((x) => w.includes(x)); };
  const own = families.names.filter(all);
  return (name) => all(name) && (!own.length || own.some((f) => name.includes(f)));
}

/** By its own title first, then by the name the list of openings gives one of its positions ("Caro-Kann exchange"). */
function byName(d: OpeningData, name: string, side?: Color): Place[] {
  const words = wordsOf(name);
  if (!words.length) return [];
  const is = d.book ? meant(d.book, words) : () => false;
  const hits = inOrder(d.progress, side).flatMap((o): (Place & { rank: number })[] => {
    const title = wordsOf(o.title);
    const start = startOf(o);
    if (words.every((w) => title.includes(w))) return [{ o, node: start, whole: true, rank: title.length === words.length ? 0 : 1 }];
    const at = [...namesOf(o, d.book)].filter(([, n]) => n && is(n)).map(([n]) => n).sort((a, b) => a.ply - b.ply)[0];
    if (!at) return [];
    return at.ply <= start.ply ? [{ o, node: start, whole: true, rank: 3 }] : [{ o, node: at, whole: false, rank: 2 }];
  });
  return hits.sort((a, b) => a.rank - b.rank);
}

/** By the moves: the openings that have the position, or the one the moves were in the longest and where they left it. */
function byMoves(d: OpeningData, moves: PlayedMove[], side?: Color): { places: Place[]; left?: { o: OpeningDef; at: number } } {
  const steps = moves.map((m) => ({ san: m.san, fen: m.fenAfter }));
  const all = inOrder(d.progress, side).map((o) => ({ o, nodes: nodesOf(treeOf(o), steps) }));
  const places = all.flatMap(({ o, nodes }) => { const node = nodes.at(-1); return node ? [{ o, node, whole: false }] : []; });
  if (places.length) return { places };
  const deepest = all.map(({ o, nodes }) => ({ o, at: nodes.reduce((last, n, i) => (n ? i : last), 0) })).filter((x) => x.at >= x.o.reached.length).sort((a, b) => b.at - a.at)[0];
  return { places, ...(deepest ? { left: deepest } : {}) };
}

function others(places: Place[]) {
  return places.length > 1 ? { also_in_the_course: places.slice(1, 5).map(({ o, node }) => ({ opening: o.title, he_plays: o.side, moves: pathOf(node) })) } : {};
}

// ---------- the answer ----------

export function openingFacts(d: OpeningData, input: Input) {
  const name = strArg(input, 'name', 60, false);
  const side = oneOf(input, 'color', COLORS);
  const moves = movesArg(input, 'moves', START_FEN, MOST_MOVES);
  const list = () => inOrder(d.progress).map((o) => ({
    opening: o.title, he_plays: o.side, starts_with: o.start, idea: o.idea,
    ...(begun(o, d.progress) ? { ...(o.main ? { his_main: true } : {}), his_progress: progressOf(o, d.progress, d.now) } : {}),
  }));

  if (moves?.length) {
    const { places, left } = byMoves(d, moves, side);
    if (places[0]) return { ...about(places[0].o), position: placeOut(d, places[0].o, places[0].node), ...others(places) };
    const book = d.book ? namesAlong(d.book, moves.map((m) => m.fenAfter)).at(-1) : undefined;
    const by = left && ((left.at % 2 === 0) === (left.o.side === 'white') ? 'him' : 'them');
    return {
      ...(left ? { ...about(left.o), left_it_at: { move_number: Math.floor(left.at / 2) + 1, by, ...moveWords(moves[left.at].san) } } : {}),
      in_the_course: false, ...(book ? { name: book } : {}), moves: moves.map((m) => m.san), fen: moves.at(-1)!.fenAfter,
      note: 'The course has nothing on this position. evaluate_position says what the engine thinks of it.',
    };
  }

  if (name) {
    const places = byName(d, name, side);
    const first = places[0];
    const named = () => ({ his_games_by_that_name: findGames(d, { opening: name, limit: 3, ...(side ? { color: side } : {}) }) });
    if (!first) return { in_the_course: false, note: 'The openings course of this app does not have it.', ...named(), the_course_has: list() };
    const { o, node, whole } = first;
    return {
      ...about(o), ...(whole ? teaches(o) : {}), his_progress: progressOf(o, d.progress, d.now), ...(whole ? { his_games: hisGames(d, o) } : named()),
      position: placeOut(d, o, node), ...others(places),
    };
  }

  const rows = openingsTable(d.games, d.analyses, 'all', d.book);
  const most = (color: Color) => rows.filter((r) => r.color === color).slice(0, 4)
    .map((r) => `${r.family}: ${r.games} game${r.games === 1 ? '' : 's'}, ${r.wins} won, ${r.draws} drawn, ${r.losses} lost`);
  return { the_course_has: list(), he_plays_most: { white: most('white'), black: most('black') } };
}
