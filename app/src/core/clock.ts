import type { ClockState, ParsedMove } from '../contracts/types';
import { CLOCK } from '../contracts/config';

/** Clock state from the seconds left, against the estimated game time (base + 40 x increment). */
export function clockStateOf(
  secondsLeft: number | undefined,
  baseSeconds: number,
  incrementSeconds: number,
): ClockState {
  if (secondsLeft === undefined || !Number.isFinite(secondsLeft)) return 'unknown';
  const est = baseSeconds + CLOCK.estMoves * incrementSeconds;
  if (!(est > 0)) return 'unknown';
  const share = secondsLeft / est;
  if (share <= CLOCK.panic) return 'panic';
  if (share <= CLOCK.low) return 'low';
  return 'normal';
}

/**
 * Per move: the mover's clock before the move, the time spent on it and the clock state before it.
 * The first move of each side starts from the base time. No clock data gives `unknown`.
 */
export function clockFacts(
  moves: ParsedMove[],
  baseSeconds: number,
  incrementSeconds: number,
): { clockBefore?: number; timeSpent?: number; clockState: ClockState }[] {
  const last: Record<'white' | 'black', number | undefined> = { white: undefined, black: undefined };
  const seen: Record<'white' | 'black', boolean> = { white: false, black: false };
  return moves.map((m) => {
    const prev = seen[m.color] ? last[m.color] : m.clock !== undefined && baseSeconds > 0 ? baseSeconds : undefined;
    seen[m.color] = true;
    last[m.color] = m.clock;
    const timeSpent =
      prev !== undefined && m.clock !== undefined ? Math.max(0, prev + incrementSeconds - m.clock) : undefined;
    return { clockBefore: prev, timeSpent, clockState: clockStateOf(prev, baseSeconds, incrementSeconds) };
  });
}
