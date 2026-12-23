// The player's own mistake positions as puzzles: only the ones the engine checked and found clear.
import { Chess } from 'chess.js';
import type { Drill } from '../contracts/types';
import { ownThemes } from './themes';
import type { RushPuzzle } from './types';

/** True when `uci` is a legal move in `fen`. */
function isLegal(fen: string, uci: string): boolean {
  try {
    new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return true;
  } catch {
    return false;
  }
}

/**
 * One of his own positions as a puzzle, the calm ones too (their themes are then ['other']). `d` carries the checked
 * answer (core/drills.ts checkedDrills): every right move and every good one counts, the best comes first. Null when
 * none of them can be played.
 */
export function ownPuzzle(d: Drill): RushPuzzle | null {
  const { themes, threat } = ownThemes(d.tags, d.cause, d.spot);
  const accepted = [...new Set([...d.acceptedUci, ...(d.goodUci ?? [])])].filter((u) => isLegal(d.fen, u));
  if (!accepted.length) return null;
  const p: RushPuzzle = {
    id: `own:${d.id}`,
    source: 'own',
    fen: d.fen,
    solution: [accepted[0]],
    accepted,
    rating: 1000,
    themes,
    cause: d.cause,
    gameId: d.gameId,
    ply: d.ply,
    playedSan: d.playedSan,
  };
  if (d.spot) p.spot = d.spot;
  if (threat.length) p.threat = threat;
  return p;
}
