import { describe, expect, it } from 'vitest';
import { barOf, played, sameUntil, stepFrom, stepsOf } from './line';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const line = (fen: string, win: number, mate?: number) => ({ lines: [{ uci: '', win, ...(mate !== undefined ? { mate } : {}) }] as never, done: true });

describe('the moves on the study board', () => {
  it('reads a line written either way, and stops at a move that is not legal', () => {
    expect(stepsOf(START, ['e4', 'e7e5', 'Nf3']).map((s) => s.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(stepsOf(START, ['e2e4', 'e2e4', 'Nf6']).map((s) => s.uci)).toEqual(['e2e4']);
    expect(stepsOf(START, [])).toEqual([]);
    expect(stepFrom('not a position', 'e4')).toBeNull();
  });

  it('plays along the line without losing what follows, and starts a new end elsewhere', () => {
    const steps = stepsOf(START, ['e4', 'e5', 'Nf3', 'Nc6']);
    const along = played(START, steps, 2, 'g1f3')!;
    expect(along.at).toBe(3);
    expect(along.steps).toBe(steps);
    const off = played(START, steps, 2, 'f1c4')!;
    expect(off.at).toBe(3);
    expect(off.steps.map((s) => s.san)).toEqual(['e4', 'e5', 'Bc4']);
    expect(sameUntil(off.steps, steps)).toBe(2);
    expect(played(START, steps, 2, 'e1e8')).toBeNull();
  });

  it('promotes with the piece that was chosen', () => {
    const s = stepFrom('8/P6k/8/8/8/8/7K/8 w - - 0 1', 'a7a8n');
    expect(s).toMatchObject({ san: 'a8=N', uci: 'a7a8n' });
  });
});

describe('the score bar', () => {
  it("always shows White's chance, whoever is to move", () => {
    expect(barOf(START, line(START, 60)).whiteWin).toBe(60);
    const black = stepsOf(START, ['e4'])[0].fen;
    expect(barOf(black, line(black, 60)).whiteWin).toBe(40);
  });

  it('shows nothing before the engine has a line, and a mate when it sees one', () => {
    expect(barOf(START, null)).toEqual({});
    expect(barOf(START, { lines: [], done: false })).toEqual({});
    expect(barOf(START, line(START, 100, 3))).toEqual({ whiteWin: 100, mate: 3 });
  });

  it('knows a finished game without a line: checkmate for the one who gave it, a draw in the middle', () => {
    const mated = stepsOf(START, ['f3', 'e5', 'g4', 'Qh4#']).at(-1)!.fen; // White is mated
    expect(barOf(mated, { lines: [], done: true }).whiteWin).toBe(0);
    expect(barOf('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { lines: [], done: true }).whiteWin).toBe(50); // stalemate
  });
});
