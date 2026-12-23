// What the coach is told about a running game, with made-up games.
import { describe, expect, it } from 'vitest';
import { gameNote, lastMovesNote, overNote, roomNote, sinceNote } from './playFacts';
import { parsePlay, playGame } from './play';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const at = (moves: string, playerColor: 'white' | 'black' = 'white') => {
  const p = parsePlay({ startFen: START, moves: moves ? moves.split(' ') : [], playerColor, level: 5 });
  return { p, moves: playGame(p).parsed.moves };
};
const KNIGHT = 'e2e4 e7e5 g1f3 b8c6 f1c4 c6d4';

describe('a running game in words', () => {
  it('how it began', () => {
    const { p, moves } = at(KNIGHT);
    expect(gameNote(p, moves)).toMatch(/as White, against the bot \(level 5\)[\s\S]*Moves so far: 1\.e4 e5 2\.Nf3 Nc6 3\.Bc4 Nd4$/);
    expect(gameNote(at('', 'black').p, [])).toMatch(/as Black[\s\S]*No move has been played yet/);
  });

  it('what happened since he last wrote', () => {
    const { p, moves } = at(KNIGHT);
    expect(sinceNote(KNIGHT.split(' '), p, moves)).toMatch(/Nothing was played/);
    expect(sinceNote(KNIGHT.split(' ').slice(0, 4), p, moves)).toMatch(/Played: 3\.Bc4 Nd4\.$/);
    expect(sinceNote([...KNIGHT.split(' ').slice(0, 4), 'd2d4', 'e5d4'], p, moves)).toMatch(/Taken back: d4 exd4\. Played: 3\.Bc4 Nd4\.$/);
    expect(sinceNote([...KNIGHT.split(' '), 'f3e5', 'd8g5'], p, moves)).toMatch(/Taken back: Nxe5 Qg5\.$/);
    // the bot answered first: its move begins the list
    expect(sinceNote(KNIGHT.split(' ').slice(0, 5), p, moves)).toMatch(/Played: 3\.\.\.Nd4\.$/);
  });

  it('the bot\'s last move, from his side of the board, without a chance of his', () => {
    const { p, moves } = at(KNIGHT);
    const t = lastMovesNote(p, moves);
    expect(t).toMatch(/^The bot's last move: Nd4 \(knight to d4\), from c6\. Said to the player: .*Their knight on d4 attacks your knight on f3\./);
    expect(t).toMatch(/The player's last move: Bc4 \(bishop to c4\), from f1\.\nThe position before it: r1bqkbnr\/pppp1ppp\/2n5\/4p3\/4P3\/5N2\/PPPP1PPP\/RNBQKB1R w/);
    // it leaves its pawn without a protector: that is his chance, and it is not said
    expect(t).not.toMatch(/their pawn on e5/i);
  });

  it('his own last move comes first while the bot thinks: "was that ok?"', () => {
    const { p, moves } = at('e2e4');
    expect(lastMovesNote(p, moves)).toBe(`The player's last move: e4 (pawn to e4), from e2.\nThe position before it: ${START}`);
    expect(lastMovesNote(p, [])).toBe('');
  });

  it('which of his pieces can do little', () => {
    const { moves } = at(KNIGHT);
    expect(roomNote(moves.at(-1)!.fenAfter)).toMatch(/bishop c1 0/);
    expect(roomNote('nonsense')).toBe('');
  });

  it('how it ended', () => {
    const mate = at('f2f3 e7e5 g2g4 d8h4');
    expect(overNote(mate.moves.at(-1)!.fenAfter, mate.p)).toBe('[The game is over] Checkmate: the bot won.');
    expect(overNote(START, mate.p)).toBe('');
  });
});
