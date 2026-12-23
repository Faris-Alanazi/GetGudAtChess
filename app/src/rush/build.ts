// Building the puzzle pack from the Lichess puzzle file (lichess_db_puzzle.csv), as pure steps so they can be
// tested. The script scripts/audit/puzzle-pack.audit.ts only reads the file and writes the result.
// Columns: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
import { Chess } from 'chess.js';
import type { PackRow } from './pack';
import { LICHESS_THEME, THEME_ORDER } from './themes';
import type { RushTheme } from './types';

export const PACK_RULES = {
  minRating: 400, maxRating: 2000, maxDeviation: 100, minPopularity: 80, minPlays: 200, maxMoves: 6,
  bands: 16, bandWidth: 100, perTheme: 1500,
} as const;

const MATE_THEMES: RushTheme[] = ['mate1', 'mate2', 'backRank'];

export interface CsvPuzzle {
  id: string; fen: string; moves: string[]; rating: number; deviation: number; popularity: number; plays: number;
  themes: string;
}

/** One line of the file, or null for the header, an empty line or a line cut short. */
export function parseCsvLine(line: string): CsvPuzzle | null {
  const f = line.trim().split(',');
  if (f.length < 8 || f[0] === 'PuzzleId') return null;
  const n = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const p: CsvPuzzle = {
    id: f[0], fen: f[1], moves: f[2].trim().split(/\s+/).filter(Boolean), rating: n(f[3]), deviation: n(f[4]),
    popularity: n(f[5]), plays: n(f[6]), themes: f[7].trim(),
  };
  if (!p.id || !p.fen || ![p.rating, p.deviation, p.popularity, p.plays].every(Number.isFinite)) return null;
  return p;
}

/** The theme a puzzle is filed under: its first mapped theme in THEME_ORDER; null when none is mapped. */
export function primaryTheme(themes: string): RushTheme | null {
  const mine = new Set(themes.split(/\s+/).map((w) => LICHESS_THEME[w]).filter(Boolean));
  return THEME_ORDER.find((t) => mine.has(t)) ?? null;
}

/** Passes the quality rules (rating, how sure the rating is, popularity, plays, length, a mapped theme). */
export function keepsRules(p: CsvPuzzle): boolean {
  const R = PACK_RULES;
  return p.rating >= R.minRating && p.rating <= R.maxRating && p.deviation <= R.maxDeviation
    && p.popularity >= R.minPopularity && p.plays >= R.minPlays && p.moves.length >= 2 && p.moves.length <= R.maxMoves
    && primaryTheme(p.themes) !== null;
}

/** Every move legal; a mate theme really ends in checkmate. */
export function replays(fen: string, moves: string[], themes: string): boolean {
  try {
    const c = new Chess(fen);
    for (const u of moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
    const mine = themes.split(/\s+/).map((w) => LICHESS_THEME[w]);
    if (mine.some((t) => t && MATE_THEMES.includes(t)) && !c.isCheckmate()) return false;
    return true;
  } catch {
    return false;
  }
}

export const bandOf = (rating: number) =>
  Math.max(0, Math.min(PACK_RULES.bands - 1, Math.floor((rating - PACK_RULES.minRating) / PACK_RULES.bandWidth)));

/** How many puzzles one rating band of a theme may hold: the quota spread evenly over the bands. */
export function bandQuota(perTheme: number, band: number): number {
  const B = PACK_RULES.bands;
  return Math.floor(perTheme / B) + (band < perTheme % B ? 1 : 0);
}

/** Takes rows one by one (the file is read as a stream) and keeps those that fit. */
export class PackSelector {
  readonly kept = new Map<RushTheme, PackRow[]>();
  private readonly counts = new Map<string, number>();
  seen = 0;
  dropped = { rules: 0, full: 0, replay: 0 };
  constructor(readonly perTheme: number = PACK_RULES.perTheme) {}

  /** True when the row was kept. */
  add(p: CsvPuzzle): boolean {
    this.seen++;
    if (!keepsRules(p)) { this.dropped.rules++; return false; }
    const theme = primaryTheme(p.themes)!;
    const key = `${theme}:${bandOf(p.rating)}`;
    const have = this.counts.get(key) ?? 0;
    if (have >= bandQuota(this.perTheme, bandOf(p.rating))) { this.dropped.full++; return false; }
    if (!replays(p.fen, p.moves, p.themes)) { this.dropped.replay++; return false; }
    this.counts.set(key, have + 1);
    const list = this.kept.get(theme) ?? [];
    list.push([p.id, p.fen, p.moves.join(' '), p.rating, p.themes]);
    this.kept.set(theme, list);
    return true;
  }

  rows(): PackRow[] {
    return THEME_ORDER.flatMap((t) => this.kept.get(t) ?? []);
  }

  table(): { theme: RushTheme; count: number }[] {
    return THEME_ORDER.map((theme) => ({ theme, count: this.kept.get(theme)?.length ?? 0 }));
  }
}

/** Checks a pack that is already built: every row replays and turns into a puzzle. Returns the bad ids. */
export function badRows(rows: PackRow[]): string[] {
  return rows.filter(([, fen, moves, , themes]) => !replays(fen, moves.split(' '), themes)).map(([id]) => id);
}
