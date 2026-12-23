// Every number of the Progress page as one game's piece of it (eval/chance.ts Part): over many games the number is the sum
// of the pieces over the sum of their weights. That is what lets the chance test deal games out again without working
// everything out anew. monthly.test.ts checks that the pieces add up to the very numbers the month table shows.
import type { GameAnalysis, GameRecord } from '../contracts/types';
import type { Book } from '../core/openings';
import { accuracySums } from '../core/win';
import { EVENTS_VERSION } from '../core/events';
import type { Part } from './chance';
import { allSkills, computeMatrix } from './matrix';
import { SPOT_LIST } from './spots';

/**
 * Numbers that need more than one game to mean anything (the game before, the usual game, the usual first move): they have
 * no pieces, so they are shown and never called better or worse.
 */
const NEEDS_MORE_GAMES = new Set(['tilt', 'session_length', 'steady_play', 'first_move_white']);
const PHASE_ROWS = { opening_accuracy: 'opening', middlegame_accuracy: 'middlegame', endgame_accuracy: 'endgame' } as const;

/** One game's pieces by the row ids of the month table (eval/monthly.ts). */
export type GameParts = ReadonlyMap<string, Part>;

/** What was counted already: every tab of the page asks for the same games. A saved analysis is replaced, never changed. */
const counted = new WeakMap<GameAnalysis, { g: GameRecord; book: Book | null | undefined; parts: GameParts }>();

export function gameParts(g: GameRecord, a: GameAnalysis, book?: Book | null): GameParts {
  const known = counted.get(a);
  if (known && known.g === g && known.book === book) return known.parts;
  const parts = countParts(g, a, book);
  counted.set(a, { g, book, parts });
  return parts;
}

function countParts(g: GameRecord, a: GameAnalysis, book?: Book | null): GameParts {
  const out = new Map<string, Part>();
  // the same code that makes the numbers, over this one game: a rate from n examples counts n times
  const m = computeMatrix([g], { [g.id]: a }, { speed: 'all', weighted: false, book });
  for (const s of allSkills(m)) {
    if (s.value === null || !(s.n > 0) || NEEDS_MORE_GAMES.has(s.id) || s.id in PHASE_ROWS) continue;
    out.set(s.id, [s.value * s.n, s.n]);
  }
  // accuracy by part of the game counts every move once
  for (const [id, phase] of Object.entries(PHASE_ROWS)) {
    const t = accuracySums(a.moves, 'player', phase);
    if (t.weights > 0) out.set(id, [t.sum, t.weights]);
  }
  out.set('score', [g.result === 'win' ? 100 : g.result === 'draw' ? 50 : 0, 1]);
  if (m.headline.accuracy !== null) out.set('accuracy', [m.headline.accuracy, 1]);
  out.set('blunders', [m.headline.mistakesPerGame.blunder, 1]);
  out.set('mistakes', [m.headline.mistakesPerGame.mistake, 1]);
  out.set('inaccuracies', [m.headline.mistakesPerGame.inaccuracy, 1]);
  out.set('misses', [m.headline.mistakesPerGame.miss, 1]);
  // weak spots, times a game: only games counted with the current rules carry their kind
  if (a.eventsVersion === EVENTS_VERSION) {
    for (const s of SPOT_LIST) {
      if (s.named) out.set(`spot:${s.id}`, [a.ledger.filter((e) => e.spot === s.id).length, 1]);
    }
  }
  return out;
}
