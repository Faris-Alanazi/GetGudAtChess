// Board vision for the trainer: one move of one of his games per item. The moves come from the same picker as before
// (core/visionPicker.ts): the ones he got wrong first, then usually around one of his real mistakes. The looks he is asked
// follow his level (eval/vision.ts), and look 2 only where the engine agreed (server/vision).
import type { GameAnalysis, GameRecord, VisionAttempt } from '../contracts/types';
import { pickStretch, STRETCH_MOVES, type DangerOk, type Stretch } from '../core/visionPicker';
import { dueMoves, VISION_LEVELS, visionLevel } from '../eval/vision';
import type { ItemWhy, LookItem } from './types';

export interface LookSource {
  games: GameRecord[];
  analyses: Record<string, GameAnalysis>;
  attempts: VisionAttempt[];
  dangerOk: DangerOk;
  now: number;
}

/** The games of his last looks are left alone for a while. */
const REST_GAMES = 6;

function level(src: LookSource) {
  const n = visionLevel(src.attempts).level;
  return { n, looks: VISION_LEVELS[n - 1].looks };
}

function lastGames(attempts: VisionAttempt[]): Set<string> {
  const out = new Set<string>();
  for (const a of [...attempts].sort((x, y) => y.at - x.at)) {
    if (out.size >= REST_GAMES) break;
    out.add(a.gameId);
  }
  return out;
}

/** Every move of a stretch as an item of its own. */
function oneByOne(s: Stretch, lv: ReturnType<typeof level>, why: ItemWhy): LookItem[] {
  return s.moves.map((move) => {
    const id = `${s.gameId}:${move.ply}`;
    return { kind: 'look', id: `look:${id}`, why, stretch: { ...s, id, moves: [move], endsAtMistake: move.isPlayer && move.loss >= 10 }, looks: lv.looks, level: lv.n };
  });
}

/** Up to `n` single moves, each from another game: at most all but one of them he got wrong before, the rest are new. */
export function pickLooks(src: LookSource, n: number, rng: () => number): LookItem[] {
  const lv = level(src);
  const due = dueMoves(src.attempts, src.now);
  const rest = lastGames(src.attempts);
  const out: LookItem[] = [];
  const pick = (avoid: Set<string>, again: typeof due) =>
    pickStretch(src.games, src.analyses, { seed: Math.floor(rng() * 2 ** 31), looks: lv.looks, length: 1, dangerOk: src.dangerOk, avoid, due: again });
  while (out.length < n) {
    const used = new Set(out.map((l) => l.stretch.gameId));
    const back = out.length < Math.max(1, n - 1) && due.some((d) => !used.has(d.gameId)) ? pick(used, due) : null;
    const s = back?.review ? back : (pick(new Set([...used, ...rest]), []) ?? pick(used, []));
    if (!s) break;
    out.push(...oneByOne(s, lv, s.review ? 'again' : 'level'));
  }
  return out;
}

/** Six moves in a row of one game, both sides', one item each. */
export function pickLookStretch(src: LookSource, rng: () => number): LookItem[] {
  const lv = level(src);
  const seed = Math.floor(rng() * 2 ** 31);
  const base = { seed, looks: lv.looks, length: STRETCH_MOVES, dangerOk: src.dangerOk, due: dueMoves(src.attempts, src.now) };
  const s = pickStretch(src.games, src.analyses, { ...base, avoid: lastGames(src.attempts) }) ?? pickStretch(src.games, src.analyses, base);
  return s ? oneByOne(s, lv, s.review ? 'again' : 'level') : [];
}
