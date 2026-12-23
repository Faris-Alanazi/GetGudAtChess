import { describe, expect, it } from 'vitest';
import type { Color } from '../contracts/types';
import type { SideChoice } from './moves';
import { afterAnswer, FIRST_PICK, NO_REPEAT, nextSquare, screenSteps, type SquarePrompt } from './picker';
import { buildSkill, emptySkill, withAnswer, type SideSkill } from './skill';
import { ALL_SQUARES, FILES } from './squares';
import type { NotationAnswer } from './types';

/** A repeatable random source (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A simulated player: his time on a square, and the square he clicks instead (null: right). */
interface Player {
  ms(sq: string, side: Color, rnd: () => number): number;
  miss?(sq: string, side: Color, rnd: () => number): string | null;
}
interface Logged extends SquarePrompt { ok: boolean; picked?: string }

/** Every square at about one second (give or take 10%), never missed. */
const steady: Player = { ms: (_sq, _side, rnd) => 1000 * (0.9 + 0.2 * rnd()) };

/** Runs the picker with a simulated player: each prompt is answered and the answer goes into his skills. */
function run(picks: number, choice: SideChoice, player: Player, seed = 1, start?: Record<Color, SideSkill>) {
  const rnd = seeded(seed);
  let skills = start ?? { white: emptySkill('white'), black: emptySkill('black') };
  let st = FIRST_PICK;
  const log: Logged[] = [];
  for (let i = 0; i < picks; i++) {
    const { prompt, state } = nextSquare(st, skills, choice, rnd);
    const picked = player.miss?.(prompt.square, prompt.side, rnd) ?? null;
    const ok = picked == null;
    const a: NotationAnswer = {
      mode: 'square', target: prompt.square, side: prompt.side, ms: Math.round(player.ms(prompt.square, prompt.side, rnd)), ok, at: i,
      ...(picked ? { picked } : {}),
    };
    skills = { ...skills, [prompt.side]: withAnswer(skills[prompt.side], a) };
    st = afterAnswer(state, prompt, { ok, ...(picked ? { picked } : {}) }, rnd);
    log.push({ ...prompt, ok, ...(picked ? { picked } : {}) });
  }
  return { log, skills };
}

const countBy = (log: Logged[], from = 0) => {
  const c: Record<string, number> = Object.fromEntries(ALL_SQUARES.map((s) => [s, 0]));
  for (const p of log.slice(from)) c[p.square]++;
  return c;
};
const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
/** The square next to it on the same rank (the usual mix-up). */
const beside = (sq: string) => FILES[FILES.indexOf(sq[0]) === 7 ? 6 : FILES.indexOf(sq[0]) + 1] + sq[1];

describe('Find the square: 10,000 seeded picks', () => {
  it('no square comes back within 8 prompts', () => {
    for (const choice of ['white', 'black', 'both'] as const) {
      const { log } = run(10_000, choice, steady, 3);
      const repeats = log.filter((p, i) => log.slice(Math.max(0, i - NO_REPEAT), i).some((q) => q.square === p.square));
      expect(repeats, choice).toEqual([]);
    }
  });

  it('a square at twice his target comes up at least twice as often as a square at his target', () => {
    const slow = new Set(['b2', 'g7', 'd5', 'e1']);
    const player: Player = { ms: (sq, _side, rnd) => (slow.has(sq) ? 2000 : 1000) * (0.9 + 0.2 * rnd()) };
    const { log, skills } = run(10_000, 'white', player, 5);
    expect(skills.white.targetMs).toBeGreaterThan(900);
    expect(skills.white.targetMs).toBeLessThan(1100);
    const c = countBy(log, 64);
    const slowCount = mean([...slow].map((s) => c[s]));
    const usual = mean(ALL_SQUARES.filter((s) => !slow.has(s)).map((s) => c[s]));
    console.info(`[picker] 2x target: ${slowCount.toFixed(0)} vs ${usual.toFixed(0)} per square, ratio ${(slowCount / usual).toFixed(2)}`);
    expect(slowCount / usual).toBeGreaterThanOrEqual(2);
    // each slow square on its own, not only on average
    for (const s of slow) expect(c[s], s).toBeGreaterThanOrEqual(2 * usual);
  });

  it('every square comes up, and none waits too long', () => {
    const slow = new Set(['a1', 'h8', 'c6', 'f3', 'd4', 'e5', 'b7', 'g2']);
    const player: Player = { ms: (sq, _side, rnd) => (slow.has(sq) ? 2500 : 1000) * (0.9 + 0.2 * rnd()) };
    const { log } = run(10_000, 'white', player, 7);
    const c = countBy(log);
    const fewest = Math.min(...Object.values(c));
    // the longest wait between two asks of the same square
    const lastAt: Record<string, number> = {};
    let longest = 0;
    log.forEach((p, i) => {
      if (lastAt[p.square] != null) longest = Math.max(longest, i - lastAt[p.square]);
      lastAt[p.square] = i;
    });
    console.info(`[picker] every square: fewest ${fewest} times in 10,000, longest wait ${longest} prompts`);
    expect(Object.keys(lastAt)).toHaveLength(64);
    expect(fewest).toBeGreaterThanOrEqual(60);
    expect(longest).toBeLessThanOrEqual(400);
  });

  it('a missed square comes back after 3 to 5 other prompts, the square clicked instead soon after the miss', () => {
    const player: Player = {
      ms: (_sq, _side, rnd) => 1000 * (0.9 + 0.2 * rnd()),
      miss: (sq, _side, rnd) => (rnd() < 0.08 ? beside(sq) : null),
    };
    const { log } = run(10_000, 'both', player, 11);
    // a miss on a planned prompt plans nothing more (see the stubborn player below)
    const misses = log.map((p, i) => ({ p, i })).filter(({ p }) => !p.ok && p.reason !== 'reask' && p.reason !== 'mixup');
    expect(misses.length).toBeGreaterThan(500);
    const back: number[] = [];
    let pairs = 0;
    for (const { p, i } of misses) {
      const j = log.findIndex((q, k) => k > i && q.square === p.square && q.side === p.side);
      back.push(j - i);
      if (log.slice(i + 1, i + 4).some((q) => q.square === p.picked && q.side === p.side)) pairs++;
    }
    console.info(`[picker] re-ask after ${Math.min(...back)} to ${Math.max(...back)} prompts; mixed-up square within 3 prompts: ${pairs} of ${misses.length}`);
    // within 3 to 6 prompts: 3 to 5 other prompts in between
    expect(Math.min(...back)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...back)).toBeLessThanOrEqual(6);
    expect(pairs / misses.length).toBeGreaterThan(0.9);
    // a square inside the last 8 prompts is always a planned one
    const early = log.filter((p, i) => log.slice(Math.max(0, i - NO_REPEAT), i).some((q) => q.square === p.square));
    expect(early.every((p) => p.reason === 'reask' || p.reason === 'mixup')).toBe(true);
  });

  it('a mix-up he keeps making comes back often, but never in a loop', () => {
    // he always clicks f6 for e6 and g7 for h7 (found in the browser: re-asks of re-asks filled 58 of 80 prompts)
    const player: Player = { ms: steady.ms, miss: (sq) => (sq === 'e6' ? 'f6' : sq === 'h7' ? 'g7' : null) };
    const { log } = run(3_000, 'white', player, 37);
    const later = log.slice(64);
    const planned = later.filter((p) => p.reason === 'reask' || p.reason === 'mixup').length / later.length;
    const c = countBy(later);
    const usual = mean(ALL_SQUARES.filter((s) => !['e6', 'f6', 'h7', 'g7'].includes(s)).map((s) => c[s]));
    let most = 0;
    for (let i = 0; i + 12 <= later.length; i++) {
      const w = countBy(later.slice(i, i + 12));
      most = Math.max(most, ...Object.values(w));
    }
    console.info(`[picker] stubborn mix-ups: planned ${(100 * planned).toFixed(0)}% of prompts; e6 ${c.e6}, h7 ${c.h7}, f6 ${c.f6}, g7 ${c.g7} against ${usual.toFixed(0)} per other square; most in 12 prompts: ${most}`);
    expect(planned).toBeLessThan(0.15);
    expect(c.e6).toBeGreaterThan(2 * usual);
    expect(c.h7).toBeGreaterThan(2 * usual);
    expect(most).toBeLessThanOrEqual(2);
  });

  it('calibration asks all 64 squares, spread over the board, before the weighted picks start', () => {
    for (const [choice, seed] of [['white', 1], ['black', 2], ['white', 3]] as const) {
      const { log } = run(200, choice, steady, seed);
      const first = log.findIndex((p) => p.reason === 'weighted');
      expect(first).toBe(64);
      expect(new Set(log.slice(0, 64).map((p) => p.square)).size).toBe(64);
      // spread: never next to the one before (the last few of the pack may have to be)
      const close = log.slice(1, 60).filter((p, i) => screenSteps(p, log[i]) < 2);
      expect(close).toEqual([]);
    }
    // with misses on the way, re-asks come in between, but still all 64 before any weighted pick
    const player: Player = { ms: steady.ms, miss: (sq, _side, rnd) => (rnd() < 0.15 ? beside(sq) : null) };
    const { log } = run(300, 'white', player, 9);
    const first = log.findIndex((p) => p.reason === 'weighted');
    expect(new Set(log.slice(0, first).map((p) => p.square)).size).toBe(64);
  });

  it('weighted picks are never next to the last square, as seen on the screen', () => {
    const { log } = run(5_000, 'both', steady, 13);
    const close = log.filter((p, i) => i > 0 && p.reason === 'weighted' && screenSteps(p, log[i - 1]) < 2);
    expect(close).toEqual([]);
  });

  it('Both gives the weaker side more practice, not 50/50', () => {
    const player: Player = { ms: (_sq, side, rnd) => (side === 'black' ? 1500 : 1000) * (0.9 + 0.2 * rnd()) };
    const { log } = run(10_000, 'both', player, 17);
    const later = log.slice(500);
    const black = later.filter((p) => p.side === 'black').length / later.length;
    console.info(`[picker] Both, Black 1.5x slower: Black gets ${(100 * black).toFixed(0)}%`);
    expect(black).toBeGreaterThan(0.6);
    // equal sides share evenly
    const even = run(4_000, 'both', steady, 19).log.slice(500);
    const share = even.filter((p) => p.side === 'black').length / even.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
  });

  it('Both: a side never trained comes first until its 64 squares are tried', () => {
    const white = buildSkill(run(600, 'white', steady, 23).log.map((p, i) => (
      { mode: 'square', target: p.square, side: 'white', ms: 1000, ok: true, at: i } satisfies NotationAnswer)), 'white');
    const { log } = run(60, 'both', steady, 29, { white, black: emptySkill('black') });
    const black = log.filter((p) => p.side === 'black').length / log.length;
    expect(black).toBeGreaterThan(0.6);
  });

  it('a side no longer chosen drops its planned re-asks', () => {
    const rnd = seeded(31);
    const skills = { white: emptySkill('white'), black: emptySkill('black') };
    let { prompt, state } = nextSquare(FIRST_PICK, skills, 'black', rnd);
    state = afterAnswer(state, prompt, { ok: false, picked: beside(prompt.square) }, rnd);
    expect(state.plan).toHaveLength(2);
    for (let i = 0; i < 8; i++) ({ prompt, state } = nextSquare(state, skills, 'white', rnd));
    expect(state.plan).toEqual([]);
    expect(prompt.side).toBe('white');
  });
});
