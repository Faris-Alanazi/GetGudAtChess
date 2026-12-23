// What the bot's levels are beside the people the player really meets: how much winning chance the opponents give away
// per move in the player's own analysed games, next to what each level gives away (core/bot.ts). So "Even match" is true
// for everybody, and it moves up by itself when the opponents get stronger.
import type { GameAnalysis, GameRecord } from '../contracts/types';
import { BOT_LEVELS } from '../core';
import { countsForEvaluation } from './matrix';

/** The newest games looked at, and how many it takes before anything is said. */
export const MATCH = { latest: 100, least: 10 };
/** The moves the levels were measured on: after the opening, before the long endings, and never in a decided game. */
const MOVES = { from: 6, to: 35 };
/** A level is an even match when it gives away between 0.7 and 1.4 times as much as the people do. */
const EVEN = { from: 0.7, to: 1.4 };

/** Winning chance (points of 100) the opponents give away per move, or null while too few games are analysed. */
export function opponentsLoss(games: GameRecord[], analyses: Record<string, GameAnalysis | undefined>): number | null {
  const met = games
    .filter((g) => g.source !== 'app' && countsForEvaluation(g) && analyses[g.id])
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, MATCH.latest);
  if (met.length < MATCH.least) return null;
  let sum = 0;
  let n = 0;
  for (const g of met) {
    for (const m of analyses[g.id]!.moves) {
      if (m.isPlayer || m.decided || m.moveNumber < MOVES.from || m.moveNumber > MOVES.to) continue;
      sum += m.loss;
      n++;
    }
  }
  return n ? sum / n : null;
}

/** The level that plays about as well as those people; null when nothing is known yet, or when even the easiest is stronger. */
export function evenLevel(theirs: number | null): number | null {
  if (!theirs) return null;
  const off = (b: { loss: number }) => Math.abs(Math.log(b.loss / theirs));
  const near = [...BOT_LEVELS].sort((a, b) => off(a) - off(b))[0];
  const share = near.loss / theirs;
  return share >= EVEN.from && share <= EVEN.to ? near.level : null;
}

export interface BotWords { name: string; note: string }

const LAST: Record<number, BotWords> = {
  7: { name: 'Nearly perfect', note: 'Always plays the best move it finds.' },
  8: { name: 'Full strength', note: 'The strongest one here. It thinks longest and always plays the best move it finds.' },
};
/** Before the player's own games say more: each level beside the first. */
const UNKNOWN: Record<number, BotWords> = {
  1: { name: 'The easiest', note: 'Plays about as well as people rated 500 to 900 on chess.com.' },
  2: { name: 'Step up', note: 'Gives away less than level 1. The next step when that gets easy.' },
  3: { name: 'Hard', note: 'Gives away about half as much as level 1.' },
  4: { name: 'Very hard', note: 'Gives away about a third as much as level 1.' },
  5: { name: 'Punishing', note: 'Gives away about a fifth as much as level 1, and takes almost everything you leave open.' },
  6: { name: 'Rarely slips', note: 'Good for seeing which mistakes get punished.' },
};

/** The name of a level and what it means for this player. `theirs`: opponentsLoss. */
export function botWords(level: number, theirs: number | null): BotWords {
  const bot = BOT_LEVELS.find((b) => b.level === level) ?? BOT_LEVELS[0];
  if (LAST[bot.level]) return LAST[bot.level];
  if (!theirs) return UNKNOWN[bot.level];
  const even = evenLevel(theirs);
  if (bot.level === even) return { name: 'Even match', note: 'Plays about as well as the people you meet.' };
  const share = bot.loss / theirs;
  if (share > 2) return { name: 'Much easier', note: 'Gives away more than twice as much as the people you meet.' };
  if (share > 1) return { name: 'Easier', note: 'Gives away more than the people you meet.' };
  if (share >= 1 / 2) return { name: 'Step up', note: `Gives away less than the people you meet.${bot.level - 1 === even ? ` The next step when level ${even} gets easy.` : ''}` };
  if (share >= 1 / 3) return { name: 'Hard', note: 'Gives away less than half as much as the people you meet.' };
  if (share >= 1 / 5) return { name: 'Very hard', note: 'Gives away less than a third as much as the people you meet.' };
  if (share >= 1 / 8) return { name: 'Punishing', note: 'Gives away less than a fifth as much as the people you meet, and takes almost everything you leave open.' };
  return { name: 'Rarely slips', note: 'Much too strong for an even game. Good for seeing which mistakes get punished.' };
}
