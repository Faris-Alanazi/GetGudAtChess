// The steps of a board-vision round: a move plays, its looks are asked one by one, each is checked, until the last one.
import { describe, expect, it } from 'vitest';
import type { VisionLook } from '../../../contracts/types';
import { pictureOf, type Stretch, type StretchMove } from '../../../core';
import {
  attemptOf, beginRound, checkRound, checkedWords, clearTaps, isLastLook, lookOf, looksOn, moveTitle, nextLook, playRoundMove, roundClean, tapSquare,
} from './round';
import { checkAnswer } from './marks';

const BOTH: VisionLook[] = ['attacks', 'danger'];
const move = (ply: number, fen: string, uci: string, looks: VisionLook[]): StretchMove => ({ ply, picture: pictureOf(fen, uci)!, isPlayer: false, loss: 0, looks });
// Black's bishop goes to c5: it attacks the knight on d4, and can take it.
const FIRST = move(20, '4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5', BOTH);
// A king steps aside: it attacks nothing, and nothing is in danger. The engine did not agree on look 2 here.
const SECOND = move(21, '4k3/8/8/8/3N4/8/8/7K w - - 0 1', 'h1g1', ['attacks']);
const stretch = (moves: StretchMove[]): Stretch => ({
  id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, moves, endsAtMistake: false, review: false,
});
const begin = (moves = [FIRST, SECOND]) => playRoundMove(beginRound(stretch(moves), BOTH), 1000);

describe('a round of board vision', () => {
  it('begins with the board before the move; the first look is asked once the move is played', () => {
    const r = beginRound(stretch([FIRST]), BOTH);
    expect(r.phase).toBe('move');
    expect(tapSquare(r, 'd4')).toBe(r);
    const a = playRoundMove(r, 1000);
    expect(a).toMatchObject({ phase: 'ask', since: 1000 });
    expect(lookOf(a)).toBe('attacks');
    expect(looksOn(a)).toEqual(BOTH);
  });

  it('a tap picks a piece, a second tap lets it go, an empty square says so', () => {
    let r = tapSquare(begin(), 'd4');
    expect(r.picked).toEqual(['d4']);
    r = tapSquare(r, 'a1');
    expect(r).toMatchObject({ picked: ['d4'], note: 'There is no piece on that square.' });
    r = tapSquare(r, 'd4');
    expect(r).toMatchObject({ picked: [], note: '' });
    expect(clearTaps(tapSquare(r, 'd4')).picked).toEqual([]);
  });

  it('a check keeps what was found, missed and wrong, and the time it took', () => {
    const r = checkRound(tapSquare(begin(), 'd4'), 3500);
    expect(r.phase).toBe('checked');
    expect(r.checked).toMatchObject({ look: 'attacks', found: ['d4'], missed: [], wrong: [] });
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ ply: 20, ms: 2500 });
    expect(checkRound(r, 9000)).toBe(r);
    expect(attemptOf(r, 2, 'drill', 5000)).toEqual({
      id: 'g:20:attacks:5000', at: 5000, look: 'attacks', gameId: 'g', ply: 20, fen: FIRST.picture.fenAfter,
      answer: 1, found: 1, missed: 0, wrong: 0, ms: 2500, level: 2, source: 'drill',
    });
  });

  it('the next look of the same move, then the next move, then it is over', () => {
    let r = checkRound(tapSquare(begin(), 'd4'), 2000);
    expect(isLastLook(r)).toBe(false);
    r = nextLook(r, 2500)!;
    expect(r).toMatchObject({ phase: 'ask', i: 0, j: 1, picked: [], checked: null, since: 2500 });
    expect(lookOf(r)).toBe('danger');
    r = nextLook(checkRound(r, 3000), 3500)!;
    expect(r).toMatchObject({ phase: 'move', i: 1, j: 0 });
    r = playRoundMove(r, 4000);
    expect(looksOn(r)).toEqual(['attacks']);
    r = checkRound(r, 4500);
    expect(isLastLook(r)).toBe(true);
    expect(nextLook(r, 5000)).toBeNull();
    expect(r.results.map((x) => [x.ply, x.look, x.ms])).toEqual([[20, 'attacks', 1000], [20, 'danger', 500], [21, 'attacks', 500]]);
  });

  it('is clean only when nothing was missed and nothing tapped by mistake', () => {
    const right = nextLook(checkRound(tapSquare(begin([FIRST]), 'd4'), 2000), 2100)!;
    expect(roundClean(checkRound(tapSquare(right, 'd4'), 2500).results)).toBe(true);
    expect(roundClean(checkRound(right, 2500).results)).toBe(false);
  });
});

describe('the words of a round', () => {
  it('names the move, whose it is and its number', () => {
    expect(moveTitle(FIRST)).toBe('Their move 10... bishop to c5');
    expect(moveTitle({ ...SECOND, isPlayer: true })).toBe('Your move 11. king to g1');
  });

  it('says how an answer went, in one line', () => {
    const words = (picked: string[], m = FIRST) => checkedWords(checkAnswer(m.picture, 'attacks', picked));
    expect(words(['d4'])).toEqual({ clean: true, text: '1 of 1 found.' });
    expect(words(['h1'])).toEqual({ clean: false, text: '0 of 1 found, 1 tapped by mistake.' });
    expect(words([], SECOND)).toEqual({ clean: true, text: 'Right: nothing.' });
    expect(words(['d4'], SECOND)).toEqual({ clean: false, text: 'There was nothing to find.' });
  });
});
