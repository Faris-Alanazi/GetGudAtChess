// For the tests only: two short games that began from a set-up position, read by the app's own game reader
// (core/pgn.ts parseGame), and a normal game. Nothing in the app imports this file.
import { parseGame } from '../../core/pgn';

/** White moves first, at move 12: "12. c3 Nf6 13. d4 ...". Its moves are the game's plies 23 to 28. */
export const WHITE_FIRST_FEN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 12';
export const WHITE_FIRST = parseGame(`[SetUp "1"]\n[FEN "${WHITE_FIRST_FEN}"]\n\n12. c3 Nf6 13. d4 exd4 14. cxd4 Bb4+ *`);

/** Black moves first, at move 30: "30… Nf6 31. d4 ...". Its moves are the game's plies 60 to 64. */
export const BLACK_FIRST_FEN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq - 0 30';
export const BLACK_FIRST = parseGame(`[SetUp "1"]\n[FEN "${BLACK_FIRST_FEN}"]\n\n30... Nf6 31. d4 exd4 32. cxd4 Bb4+ *`);

/** A normal game from the usual start: its steps and its plies are the same numbers. */
export const NORMAL = parseGame('1. e4 e5 2. Nf3 Nc6 *');
