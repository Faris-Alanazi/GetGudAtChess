import type { EnginePool } from './engine/pool';

const BOT_NODES = [2000, 5000, 10000, 20000, 50000, 100000, 300000, 1000000];
const BOT_RANDOM = [0.35, 0.25, 0.18, 0.12, 0.07, 0.03, 0, 0];
const BOT_LINES = 4;

/**
 * The levels, and the winning chance (points of 100) each gives away per move, measured in positions of real rapid games:
 * 200 of them for levels 1 to 4, 37 for the others, where the order was certain up to level 6. The people who played those
 * games, rated 500 to 900 on chess.com, gave away 5.7. The names of the levels: eval/botMatch.ts.
 */
export const BOT_LEVELS: { level: number; loss: number }[] = [
  { level: 1, loss: 5 },
  { level: 2, loss: 3.5 },
  { level: 3, loss: 2.6 },
  { level: 4, loss: 1.7 },
  { level: 5, loss: 1 },
  { level: 6, loss: 0.6 },
  { level: 7, loss: 0.3 },
  { level: 8, loss: 0.1 },
];

/** The bot's move (uci) at a level from 1 to 8. */
export async function botMove(pool: EnginePool, fen: string, level: number): Promise<string> {
  const i = Math.max(0, Math.min(BOT_NODES.length - 1, Math.round(level) - 1));
  const lines = await pool.analyse(fen, { nodes: BOT_NODES[i], multipv: BOT_LINES });
  if (lines.length === 0) throw new Error('No legal moves in this position.');
  if (lines.length > 1 && Math.random() < BOT_RANDOM[i]) {
    const alt = lines.slice(1, BOT_LINES);
    return alt[Math.floor(Math.random() * alt.length)].uci;
  }
  return lines[0].uci;
}
