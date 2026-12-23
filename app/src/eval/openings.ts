import type { GameAnalysis, GameRecord, OpeningRow, ProfileSpeed } from '../contracts/types';
import { followBook, type Book } from '../core/openings';
import { parseGame } from '../core/pgn';
import { countsForEvaluation } from './matrix';

/**
 * The family part of a book name: up to its first ":" or ",", without "Accepted" or "Declined" (what the other side
 * chose is not another opening, and chess.com files those games together too). "Caro-Kann Defense: Advance Variation"
 * -> "Caro-Kann Defense"; "King's Gambit Accepted: Kieseritzky Gambit" -> "King's Gambit".
 */
export function bookFamily(name: string): string {
  return name.split(/[:,]/)[0].trim().replace(/ (Accepted|Declined)$/, '');
}

/** Parsed games' book families, so a long list parses each game once (games are never edited, only replaced). */
const parsed = new Map<string, string | null>();

/**
 * The opening a game is filed under, the same on every page: the book's name for the last known position the game
 * reached (the name the review shows on its book moves), its family part (bookFamily), e.g. "Caro-Kann Defense".
 * chess.com names openings by its own list (it says "Caro Kann Defense", "Reti Opening" where the book says
 * "Zukertort Opening", and "Undefined"), so its name is used only when the book is not loaded or knows no move of
 * the game. Analysed games walk their saved moves; the others are read from their PGN once.
 */
export function openingOf(g: GameRecord, a: GameAnalysis | undefined, book: Book | null | undefined): string | undefined {
  const own = g.openingFamily && g.openingFamily !== 'Undefined' ? g.openingFamily : undefined;
  if (!book) return own;
  let family: string | null | undefined;
  if (a?.moves?.length) {
    const walk = followBook(book, [...a.moves].sort((x, y) => x.ply - y.ply).map((m) => m.fenAfter));
    const name = walk.length ? walk[walk.length - 1].name : undefined;
    family = name ? bookFamily(name) : null;
  } else {
    family = parsed.get(g.id);
    if (family === undefined) {
      try {
        const walk = followBook(book, parseGame(g.pgn).moves.map((m) => m.fenAfter));
        const name = walk.length ? walk[walk.length - 1].name : undefined;
        family = name ? bookFamily(name) : null;
      } catch {
        family = null;
      }
      parsed.set(g.id, family);
    }
  }
  return family ?? own;
}

/**
 * One row per opening family and colour, most played first. Games and won / drawn / lost need no engine, so every
 * counted game of the speed is in them, analysed or not; "After move 12" comes from the analysed games only.
 * With the book, a game is filed under the book's name (openingOf), as My games and the review name it.
 */
export function openingsTable(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed, book: Book | null = null,
): OpeningRow[] {
  const rows = new Map<string, OpeningRow & { winSum: number }>();
  for (const g of games) {
    if (!countsForEvaluation(g) || (speed !== 'all' && g.speed !== speed)) continue;
    const family = openingOf(g, analyses[g.id], book) ?? 'Unknown';
    const key = `${family}|${g.playerColor}`;
    const r = rows.get(key) ?? {
      family, color: g.playerColor, games: 0, wins: 0, draws: 0, losses: 0, winAtMove12: null, analysed: 0, winSum: 0,
    };
    r.games++;
    if (g.result === 'win') r.wins++;
    else if (g.result === 'draw') r.draws++;
    else r.losses++;
    const w12 = analyses[g.id]?.summary?.winAtMove12;
    if (w12 !== undefined) { r.winSum += w12; r.analysed++; }
    rows.set(key, r);
  }
  return [...rows.values()]
    .map(({ winSum, ...r }) => ({ ...r, winAtMove12: r.analysed ? winSum / r.analysed : null }))
    .sort((a, b) => b.games - a.games || a.family.localeCompare(b.family));
}
