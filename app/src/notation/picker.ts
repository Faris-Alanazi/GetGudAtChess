// Find the square: which square comes next, and from which side. Pure functions with a random source: the drill keeps
// a PickerState between prompts, and picker.test.ts runs 10,000 seeded picks through them.
//
// In order:
// 1. A planned prompt that is due comes first. A missed square comes back after 3 to 5 other prompts; the square he
//    clicked by mistake (the other half of the mixed-up pair) comes after 1 or 2. Once: missing a planned prompt
//    plans nothing more.
// 2. Calibration: while a side has squares never asked, those come first, spread over the board, so every square has
//    a first time before any weighing starts.
// 3. Otherwise a draw by weight (skill.ts squareNeed): slow squares, missed squares, little-known squares and squares
//    not seen for a long time come up more, and every square keeps a weight of at least 1.
// Never one of the last 8 squares, and never next to the last one as seen on the screen (at least two king steps
// away), except a planned prompt. Both: the side is drawn by need, so the weaker side comes up more often.
import type { Color } from '../contracts/types';
import type { SideChoice } from './moves';
import { blackShare, sideLevel, squareNeed, unseenSquares, type SideSkill } from './skill';
import { ALL_SQUARES, FILES } from './squares';

/** A square does not come back within this many prompts (a planned re-ask excepted). */
export const NO_REPEAT = 8;
/** Other prompts between a miss and its re-ask. */
export const REASK_GAP: readonly [number, number] = [3, 5];
/** Other prompts between a miss and the square he clicked instead. */
export const MIXUP_GAP: readonly [number, number] = [1, 2];
/** Both: a side with squares never asked gets this share while the other side has none left. */
const CALIBRATE_SHARE = 0.75;

export type PickReason = 'reask' | 'mixup' | 'calibrate' | 'weighted';

export interface Asked { square: string; side: Color }
export interface SquarePrompt extends Asked { reason: PickReason }
export interface Planned extends Asked { due: number; kind: 'reask' | 'mixup' }

export interface PickerState {
  /** Prompts given so far: the next one has this number. */
  count: number;
  /** The last prompts, newest last. */
  recent: Asked[];
  /** Prompts planned for a given number. */
  plan: Planned[];
}

export const FIRST_PICK: PickerState = { count: 0, recent: [], plan: [] };

/** Where a square is on the screen, with that side at the bottom: column and row from the top left. */
function onScreen({ square, side }: Asked): [number, number] {
  const f = FILES.indexOf(square[0]), r = Number(square[1]) - 1;
  return side === 'white' ? [f, 7 - r] : [7 - f, r];
}

/** King steps between two squares as he sees them (the board may have turned between them). */
export function screenSteps(a: Asked, b: Asked): number {
  const [ax, ay] = onScreen(a), [bx, by] = onScreen(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/** One of the items, each with a chance in proportion to its weight. */
export function draw<T>(items: T[], weight: (t: T) => number, rnd: () => number): T {
  const ws = items.map(weight);
  let r = rnd() * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

/** Both: the side for the next prompt. A side still being calibrated comes first; then the weaker side more often. */
export function pickSide(skills: Record<Color, SideSkill>, rnd: () => number): Color {
  const newW = unseenSquares(skills.white).length > 0, newB = unseenSquares(skills.black).length > 0;
  const share = newW === newB
    ? blackShare(sideLevel(skills.white), sideLevel(skills.black))
    : newB ? CALIBRATE_SHARE : 1 - CALIBRATE_SHARE;
  return rnd() < share ? 'black' : 'white';
}

function pickOn(side: Color, skill: SideSkill, st: PickerState, plan: Planned[], rnd: () => number): SquarePrompt {
  const last = st.recent[st.recent.length - 1];
  const recent = new Set(st.recent.slice(-NO_REPEAT).map((r) => r.square));
  const planned = new Set(plan.map((p) => p.square));
  const far = (sq: string) => !last || screenSteps({ square: sq, side }, last) >= 2;
  const unseen = unseenSquares(skill);
  const calibrating = unseen.length > 0;
  const base = calibrating ? unseen : ALL_SQUARES;
  // the rules, loosened one at a time only when nothing is left (near the end of a calibration pack)
  const fresh = base.filter((sq) => !recent.has(sq) && !planned.has(sq));
  const pool = [fresh.filter(far), fresh, base.filter((sq) => sq !== last?.square), base].find((p) => p.length)!;
  // calibration: spread over the board, the farther from the last three squares the likelier
  const lastThree = st.recent.slice(-3);
  const spread = (sq: string) => Math.max(0.5, Math.min(4, ...lastThree.map((r) => screenSteps({ square: sq, side }, r))));
  const square = calibrating ? draw(pool, spread, rnd) : draw(pool, (sq) => squareNeed(skill, sq).weight, rnd);
  return { square, side, reason: calibrating ? 'calibrate' : 'weighted' };
}

/** The next prompt, and the state after it. `choice`: the side he chose (White, Black or Both). */
export function nextSquare(st: PickerState, skills: Record<Color, SideSkill>, choice: SideChoice, rnd: () => number = Math.random): { prompt: SquarePrompt; state: PickerState } {
  // a planned prompt of a side no longer chosen is dropped
  const plan = st.plan.filter((p) => choice === 'both' || p.side === choice);
  const due = plan.filter((p) => p.due <= st.count).sort((a, b) => a.due - b.due)[0];
  let prompt: SquarePrompt;
  if (due) prompt = { square: due.square, side: due.side, reason: due.kind };
  else {
    const side = choice === 'both' ? pickSide(skills, rnd) : choice;
    prompt = pickOn(side, skills[side], st, plan, rnd);
  }
  return {
    prompt,
    state: {
      count: st.count + 1,
      recent: [...st.recent, { square: prompt.square, side: prompt.side }].slice(-NO_REPEAT),
      plan: plan.filter((p) => p !== due),
    },
  };
}

/**
 * The state after an answer to the last prompt. A miss plans the square again after 3 to 5 other prompts, and the
 * square he clicked instead after 1 or 2 (when that slot is free: a run of misses does not pile up re-asks).
 * A right answer or a time-out plans nothing, and neither does a miss on a planned prompt: a mix-up he keeps making
 * would otherwise come back every few prompts without end (found in the browser: 58 of 80 prompts were re-asks and
 * their partners). The square's miss weight (skill.ts) brings it back later, within the no-repeat rule.
 */
export function afterAnswer(st: PickerState, asked: Asked & { reason?: PickReason }, got: { ok: boolean; picked?: string; timeout?: boolean }, rnd: () => number = Math.random): PickerState {
  if (got.ok || got.timeout || asked.reason === 'reask' || asked.reason === 'mixup') return st;
  const at = st.count - 1; // the number of the prompt answered
  const taken = new Set(st.plan.map((p) => p.due));
  const named = new Set(st.plan.map((p) => p.square));
  const freeIn = ([lo, hi]: readonly [number, number]) => {
    const free: number[] = [];
    for (let k = lo; k <= hi; k++) if (!taken.has(at + 1 + k)) free.push(at + 1 + k);
    return free.length ? free[Math.floor(rnd() * free.length)] : null;
  };
  const plan = [...st.plan];
  if (!named.has(asked.square)) {
    // the last slot is always free: only a later miss could have taken it
    let due = freeIn(REASK_GAP);
    if (due == null) for (due = at + 2 + REASK_GAP[1]; taken.has(due); due++);
    taken.add(due);
    plan.push({ square: asked.square, side: asked.side, due, kind: 'reask' });
  }
  const p = got.picked;
  if (p && p !== asked.square && ALL_SQUARES.includes(p) && !named.has(p)) {
    const due = freeIn(MIXUP_GAP);
    if (due != null) plan.push({ square: p, side: asked.side, due, kind: 'mixup' });
  }
  return { ...st, plan };
}
