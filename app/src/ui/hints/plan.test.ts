import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../contracts/types';
import type { BoardShape } from '../board/Board';
import { gameFenAt } from './best';
import { HINT_BRUSH, hintArrows, hintStatus, hintsWaiting, planHints, withHints, type HintPlan } from './plan';
import { nullMoveFen } from './threat';
import { ANALYSIS, GAME, START } from './testGame';

const moves = GAME.moves;
const at = (ply: number) => gameFenAt({ moves }, ply)!;
const analysed = (ply: number) => ({ moves, saved: ANALYSIS.moves, ply });
const line = (uci: string, win: number, mate?: number): EngineLine =>
  ({ uci, san: uci, win, pv: [uci], depth: 14, ...(mate === undefined ? { cp: 0 } : { mate }) });
/** The engine's answers the test knows, by position. */
const known = (answers: [string, EngineLine[]][]) => (fen: string) => answers.find(([f]) => f === fen)?.[1];
const nothing = () => undefined;

describe('what the hints need from the engine', () => {
  it('a saved game with its analysis: the best move needs no engine at all', () => {
    const plan = planHints({ fen: at(6), game: analysed(6), best: true, threat: false });
    expect(plan.fens).toEqual([]);
    expect(hintArrows(plan, nothing)).toEqual([{ orig: 'g7', dest: 'g6', brush: HINT_BRUSH.best }]);
  });

  it('the threat on a saved game: only the null position is searched; the board\'s numbers come from the analysis', () => {
    // after 3.Qh5 (Black to move) White threatens Qxf7 mate; White's saved chance after Qh5 is 45
    const plan = planHints({ fen: at(5), game: analysed(5), best: false, threat: true });
    expect(plan.threat).toEqual({ fen: at(5), nullFen: nullMoveFen(at(5)), realWin: 45 });
    expect(plan.fens).toEqual([nullMoveFen(at(5))]);
  });

  it('at the start of a saved game the threat\'s numbers are the other side of the first move\'s chance', () => {
    // White's saved chance before 1.e4 is 52; the side that "just moved" at the start is Black: 48
    expect(planHints({ fen: START, game: analysed(0), best: false, threat: true }).threat?.realWin).toBe(48);
  });

  it('a free board: the engine looks at the board first (best move, and the threat\'s numbers), then at the null position', () => {
    const plan = planHints({ fen: at(5), best: true, threat: true });
    expect(plan.fens).toEqual([at(5), nullMoveFen(at(5))]);
  });

  it('a game with no analysis: the position before the move (best), then the board and the null position (threat)', () => {
    const plan = planHints({ fen: at(5), game: { moves, ply: 5 }, best: true, threat: true });
    expect(plan.fens).toEqual([moves[4].fenBefore, at(5), nullMoveFen(at(5))]);
  });

  it('no null position is asked for when there is nothing to look for: check, checkmate', () => {
    const mated = at(7); // 4.Qxf7#
    const plan = planHints({ fen: mated, game: analysed(7), best: true, threat: true });
    expect(plan.threat).toBeNull();
    expect(plan.fens).toEqual([]);
    expect(hintArrows(plan, nothing)).toEqual([{ orig: 'h5', dest: 'f7', brush: HINT_BRUSH.best }]);
  });

  it('both switches off: nothing to ask, nothing drawn', () => {
    const plan = planHints({ fen: at(5), best: false, threat: false });
    expect(plan).toEqual({ best: null, threat: null, fens: [] });
    expect(hintArrows(plan, nothing)).toEqual([]);
  });

  it('says when an answer is still missing', () => {
    const plan = planHints({ fen: at(5), best: true, threat: true });
    expect(hintsWaiting(plan, nothing)).toBe(true);
    expect(hintsWaiting(plan, known([[at(5), [line('g7g6', 40)]], [nullMoveFen(at(5))!, [line('h5f7', 97.5, 1)]]]))).toBe(false);
  });

  it('the switches show an engine problem only while it keeps an arrow from being drawn', () => {
    const plan = planHints({ fen: at(5), best: true, threat: true });
    const answered = known([[at(5), [line('g7g6', 40)]], [nullMoveFen(at(5))!, [line('h5f7', 97.5, 1)]]]);
    // still missing an answer: working on it, and the problem is said
    expect(hintStatus(plan, nothing, null)).toEqual({ waiting: true, problem: null });
    expect(hintStatus(plan, nothing, 'The engine could not start.')).toEqual({ waiting: true, problem: 'The engine could not start.' });
    // every answer known (the page's own engine found them, say): an old problem is not shown
    expect(hintStatus(plan, answered, 'The engine could not start.')).toEqual({ waiting: false, problem: null });
    // nothing to ask (a saved game): no problem shown either
    const saved = planHints({ fen: at(6), game: analysed(6), best: true, threat: false });
    expect(hintStatus(saved, nothing, 'The engine could not start.')).toEqual({ waiting: false, problem: null });
  });
});

describe('the arrows', () => {
  const nullAfterQh5 = nullMoveFen(at(5))!;

  it('a real threat is drawn in red: the move the side that just moved would play again', () => {
    const plan = planHints({ fen: at(5), game: analysed(5), best: false, threat: true });
    expect(hintArrows(plan, known([[nullAfterQh5, [line('h5f7', 97.5, 1)]]])))
      .toEqual([{ orig: 'h5', dest: 'f7', brush: HINT_BRUSH.threat }]);
  });

  it('a quiet move is never shown as a threat', () => {
    const plan = planHints({ fen: at(5), game: analysed(5), best: false, threat: true });
    // White's chance would go from 45 to 52: under the 10-point line
    expect(hintArrows(plan, known([[nullAfterQh5, [line('g1f3', 52)]]]))).toEqual([]);
  });

  it('on a free board the threat waits for both looks, then compares them', () => {
    const plan = planHints({ fen: at(5), best: false, threat: true });
    const onlyNull = known([[nullAfterQh5, [line('d1d3', 70)]]]);
    expect(hintArrows(plan, onlyNull)).toEqual([]);
    // Black to move on the board has 48: White's side of it is 52, and 70 beats it by 18
    const both = known([[nullAfterQh5, [line('d1d3', 70)]], [at(5), [line('g7g6', 48)]]]);
    expect(hintArrows(plan, both)).toEqual([{ orig: 'd1', dest: 'd3', brush: HINT_BRUSH.threat }]);
    // the board's number is Black's (Black is to move there): Black's 35 is White's 65, and 70 is no real gain on it
    const blackLow = known([[nullAfterQh5, [line('d1d3', 70)]], [at(5), [line('g7g6', 35)]]]);
    expect(hintArrows(plan, blackLow)).toEqual([]);
  });

  it('the best move from the engine is drawn in green once it is known; a position with no move gives none', () => {
    const plan = planHints({ fen: START, best: true, threat: false });
    expect(hintArrows(plan, nothing)).toEqual([]);
    expect(hintArrows(plan, known([[START, [line('e2e4', 52)]]]))).toEqual([{ orig: 'e2', dest: 'e4', brush: HINT_BRUSH.best }]);
    expect(hintArrows(plan, known([[START, []]]))).toEqual([]);
  });

  it('a best move and a threat on the same two squares make one arrow: the best move', () => {
    const plan: HintPlan = {
      best: { source: 'saved', uci: 'g1f3', fenBefore: START },
      threat: { fen: START, nullFen: nullMoveFen(START)!, realWin: 40 },
      fens: [],
    };
    expect(hintArrows(plan, known([[nullMoveFen(START)!, [line('g1f3', 60)]]])))
      .toEqual([{ orig: 'g1', dest: 'f3', brush: HINT_BRUSH.best }]);
  });

  it('uses the board\'s own arrow colours: green is "best move" on every screen, red is danger', () => {
    expect(HINT_BRUSH).toEqual({ best: 'green', threat: 'red' });
  });
});

describe('the hint arrows next to the page\'s own drawings', () => {
  const page: BoardShape[] = [
    { orig: 'e2', dest: 'e4', brush: 'blue' },
    { orig: 'f7', brush: 'red', label: '+' },
  ];

  it('are drawn first, under the page\'s arrows, which stay as they were', () => {
    const hints: BoardShape[] = [{ orig: 'g1', dest: 'f3', brush: 'green' }];
    expect(withHints(page, hints)).toEqual([hints[0], ...page]);
  });

  it('never repeat an arrow the page already draws on the same two squares, whatever its colour', () => {
    expect(withHints(page, [{ orig: 'e2', dest: 'e4', brush: 'green' }])).toEqual(page);
  });

  it('a coloured square of the page never blocks an arrow', () => {
    const hints: BoardShape[] = [{ orig: 'h5', dest: 'f7', brush: 'red' }];
    expect(withHints(page, hints)).toEqual([hints[0], ...page]);
  });

  it('with no hints, the page\'s shapes come back unchanged', () => {
    expect(withHints(page, [])).toEqual(page);
    expect(withHints([], [])).toEqual([]);
  });
});
