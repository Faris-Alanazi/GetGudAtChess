import { describe, expect, it } from 'vitest';
import type { ParsedGame } from '../../contracts/types';
import { BLACK_FIRST, NORMAL, WHITE_FIRST } from '../games/setupGames';
import { moveRows } from './moveRows';

const listOf = (g: ParsedGame) => g.moves.map((m) => ({ ply: m.ply, san: m.san }));
const shape = (g: ParsedGame) => moveRows(listOf(g)).map((r) => [r.n, r.w?.san ?? null, r.b?.san ?? null, !!r.blackFirst]);

describe('moveRows: the rows of the Moves list, numbered from the game itself', () => {
  it('Black moved first, at move 30: the first row is "30." with "…" where White\'s move would be', () => {
    expect(shape(BLACK_FIRST)).toEqual([
      [30, null, 'Nf6', true],
      [31, 'd4', 'exd4', false],
      [32, 'cxd4', 'Bb4+', false],
    ]);
  });

  it('White moved first, at move 12: the numbering starts at 12', () => {
    expect(shape(WHITE_FIRST)).toEqual([
      [12, 'c3', 'Nf6', false],
      [13, 'd4', 'exd4', false],
      [14, 'cxd4', 'Bb4+', false],
    ]);
  });

  it('a normal game starts at 1', () => {
    expect(shape(NORMAL)).toEqual([
      [1, 'e4', 'e5', false],
      [2, 'Nf3', 'Nc6', false],
    ]);
  });

  it('no moves, no rows', () => {
    expect(moveRows([])).toEqual([]);
  });
});
