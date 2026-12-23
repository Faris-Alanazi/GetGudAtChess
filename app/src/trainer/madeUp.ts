// Made-up positions, puzzles and rounds for the tests of the practice sessions (never his own games).
import type { Drill, SpotId } from '../contracts/types';
import type { Stretch } from '../core/visionPicker';
import { seeded } from '../rush/picker';
import type { RushPuzzle, RushTheme } from '../rush/types';
import { dayStart } from './memory';
import type { OwnPosition, Sources } from './slots';
import type { DoneItem, LookItem, SafeRound, Session, TrainerCard, TrainerItem } from './types';

export const NOW = Date.parse('2026-12-22T20:00:00');
export const DAY = 86_400_000;
const FORK = { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', solution: ['d5c7', 'e8d8', 'c7a8'] };
const FREE = { fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', solution: ['d1d5', 'e8e7', 'd5e5'] };
const li = (id: string, rating: number, themes: RushTheme[], what = FREE): RushPuzzle => ({ id: `li:${id}`, source: 'lichess', rating, themes, ...what });
export const pool = Array.from({ length: 33 }, (_, k) => 400 + 50 * k)
  .flatMap((r) => Array.from({ length: 24 }, (_, i) => li(`${r}-${i}`, r, i % 3 === 0 ? ['fork'] : ['hanging'], i % 6 === 0 ? FORK : FREE)));

const drill = (n: number, spot: SpotId, p: Partial<Drill> = {}): Drill => ({
  id: `g${n}:21`, kind: 'mistake', fen: FREE.fen, sideToMove: 'white', acceptedUci: ['d1d5'], bestSan: 'Rxd5', playedSan: 'Ke2', cause: 'missed_shot', spot, tags: [],
  gameId: `g${n}`, ply: 21, createdAt: 0, box: 0, dueAt: 0, attempts: 0, correct: 0, ...p,
});
export const own = (n: number, spot: SpotId, cost: number, p: Partial<Drill> = {}): OwnPosition => ({ drill: drill(n, spot, p), cost, playedAt: NOW - n * DAY });
export const round = (n: number, safe: boolean, spot: SpotId = 'safe.into_take'): SafeRound => ({
  id: `safe:g${n}:${safe ? 30 : 31}`, gameId: `g${n}`, ply: safe ? 30 : 31, fen: FREE.fen, uci: 'd1d5', san: 'Rxd5', safe, mine: true, replies: safe ? [] : ['e8e7'], line: [], cost: safe ? 0 : 30, spot,
});
export const look = (n: number): LookItem => ({ kind: 'look', id: `look:g${n}:9`, why: 'level', looks: ['attacks'], level: 1, stretch: { id: `g${n}:9`, gameId: `g${n}`, moves: [] } as unknown as Stretch });
export const card = (id: string, kind: 'puzzle' | 'safe', box = 1, dueAt = dayStart(NOW)): TrainerCard => ({ id, kind, box, dueAt, attempts: 1, correct: 0, lastAt: NOW - DAY });

export const AIMS: SpotId[] = ['safe.into_take', 'threat.ignored', 'chance.fork'];
export function sources(p: Partial<Sources> = {}): Sources {
  const src: Sources = {
    now: NOW, rng: seeded(7), level: { rating: 1200, sd: 80, n: 60 }, themes: [], pool, puzzle: (id) => pool.find((x) => x.id === id),
    own: [
      ...Array.from({ length: 30 }, (_, i) => own(i, i % 2 ? 'safe.into_take' : 'chance.fork', 10 + i)),
      ...Array.from({ length: 10 }, (_, i) => own(100 + i, 'better.calm', 60)),
    ],
    rounds: Array.from({ length: 80 }, (_, i) => round(i, i % 2 === 0, i % 4 < 2 ? 'safe.into_take' : 'safe.fork')),
    cards: [], seen: new Set(), today: new Set(), aims: AIMS, looks: (n) => Array.from({ length: n === 'stretch' ? 6 : n }, (_, i) => look(i)), ...p,
  };
  return src;
}
export const done = (items: TrainerItem[], ok: (i: number) => boolean = () => true): DoneItem[] => items.map((item, i) => ({ item, result: { ok: ok(i), ms: 1000 }, at: NOW }));
export function play(s: Session, ok: (i: number) => boolean = () => true, most = 40): TrainerItem[] {
  const items: TrainerItem[] = [];
  while (items.length < most) {
    const next = s.next(done(items, ok));
    if (!next) break;
    items.push(next);
  }
  return items;
}
export const rating = (i: TrainerItem) => (i.kind === 'puzzle' && i.puzzle.source === 'lichess' ? i.puzzle.rating : null);
export const longestRun = (xs: string[]) => { let best = 0; let run = 0; xs.forEach((x, i) => { run = i && xs[i - 1] === x ? run + 1 : 1; best = Math.max(best, run); }); return best; };
