import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, LedgerEvent, MoveLabel, MoveRecord, SpotId } from '../../contracts/types';
import { EVENTS_VERSION } from '../../core/events';
import { OPPONENT_VERSION } from '../../core/opponent';
import { SPECIAL_VERSION } from '../../core/special';
import { ALL_KINDS, gameReport, nextOf, phasesOf, storyOf, turningPoint, type Ending } from './gameReport';
import { numberingOf } from './numbering';
import { BLACK_FIRST_FEN, WHITE_FIRST_FEN } from './setupGames';

// ----- a small made-up game: Robin Testwell (White) against Bot Sample -----

const game = (over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', playerColor: 'white', playerName: 'Robin Testwell', opponentName: 'Bot Sample',
  result: 'win', termination: 'resignation', plyCount: 12,
  ...over,
} as unknown as GameRecord);

/** One analysed move. `you` is the player's winning chance after it; `youBefore` the chance before it. */
function rec(ply: number, label: MoveLabel, youBefore: number, you: number, playerIsWhite = true, special?: 'brilliant' | 'great'): MoveRecord {
  const color = ply % 2 === 1 ? 'white' : 'black';
  const isPlayer = (color === 'white') === playerIsWhite;
  return {
    ply, moveNumber: Math.ceil(ply / 2), color, isPlayer, label, accuracy: 80, loss: 3, san: 'Qd2',
    winBefore: isPlayer ? youBefore : 100 - youBefore,
    winAfter: isPlayer ? you : 100 - you,
    whiteWinAfter: playerIsWhite ? you : 100 - you,
    ...(special ? { special } : {}),
  } as unknown as MoveRecord;
}

function moves(labels: [MoveLabel, number, ('brilliant' | 'great')?][], playerIsWhite = true): MoveRecord[] {
  let before = 50;
  return labels.map(([label, you, special], i) => {
    const r = rec(i + 1, label, before, you, playerIsWhite, special);
    before = you;
    return r;
  });
}

const ev = (ply: number, cost: number, spot?: SpotId): LedgerEvent => ({ id: `g1:${ply}`, gameId: 'g1', ply, cost, ...(spot ? { spot } : {}) } as unknown as LedgerEvent);

/** Player's chance after each move: 50 50 55 85 90 92 80 82 75 76 60 62 (the opponent's blunder at ply 4 turns it). */
const MOVES = moves([
  ['best', 50],             // 1 you: a book move
  ['best', 50],             // 2 them
  ['best', 55, 'great'],    // 3 you
  ['blunder', 85],          // 4 them
  ['best', 90, 'brilliant'], // 5 you
  ['mistake', 92],          // 6 them
  ['mistake', 80],          // 7 you
  ['inaccuracy', 82],       // 8 them
  ['miss', 75],             // 9 you
  ['good', 76],             // 10 them
  ['blunder', 60],          // 11 you
  ['excellent', 62],        // 12 them
]);

const analysis = (over: Partial<GameAnalysis> = {}): GameAnalysis => ({
  id: 'g1', gameId: 'g1', specialVersion: SPECIAL_VERSION, eventsVersion: EVENTS_VERSION,
  moves: MOVES,
  ledger: [ev(7, 12, 'safe.into_take'), ev(11, 16, 'safe.fork'), ev(9, 15, 'chance.fork')],
  summary: { accuracy: 81.4 },
  opponent: { version: OPPONENT_VERSION, ledger: [ev(4, 35, 'safe.mate')], summary: { accuracy: 64.2 } },
  ...over,
} as unknown as GameAnalysis);

const BOOK = [{ book: true }, { book: true }];

describe('gameReport', () => {
  it('lists all ten kinds for each side, in game order', () => {
    const r = gameReport(game(), analysis(), BOOK);
    expect(r.you.plies).toEqual({
      brilliant: [5], great: [3], book: [1], best: [], excellent: [], good: [], inaccuracy: [], mistake: [7], miss: [9], blunder: [11],
    });
    expect(r.them.plies).toEqual({
      brilliant: [], great: [], book: [2], best: [], excellent: [12], good: [10], inaccuracy: [8], mistake: [6], miss: [], blunder: [4],
    });
  });
  it('lists the ten kinds in the long order', () => {
    expect(ALL_KINDS).toEqual(['brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder']);
  });
  it('counts every move of a side exactly once: the ten counts add up to its moves', () => {
    for (const book of [BOOK, undefined]) {
      const r = gameReport(game(), analysis(), book);
      const sum = (side: typeof r.you) => ALL_KINDS.reduce((n, k) => n + side.plies[k].length, 0);
      expect(sum(r.you)).toBe(MOVES.filter((m) => m.isPlayer).length);
      expect(sum(r.them)).toBe(MOVES.filter((m) => !m.isPlayer).length);
    }
  });
  it('counts a book move once, under Book only; without the book list it keeps its engine mark', () => {
    const r = gameReport(game(), analysis(), BOOK);
    const where = (ply: number) => ALL_KINDS.filter((k) => [...r.you.plies[k], ...r.them.plies[k]].includes(ply));
    expect(where(1)).toEqual(['book']);
    expect(where(2)).toEqual(['book']);
    const noBook = gameReport(game(), analysis());
    expect(noBook.you.plies.book).toEqual([]);
    expect(noBook.them.plies.book).toEqual([]);
    expect(noBook.you.plies.best).toEqual([1]);
  });
  it('leaves a book move out, as the move list shows it as Book', () => {
    const noBook = gameReport(game(), analysis());
    expect(noBook.you.plies.best).toEqual([1]);
    expect(noBook.them.plies.best).toEqual([2]);
    const r = gameReport(game(), analysis(), BOOK);
    expect(r.you.plies.best).toEqual([]);
    expect(r.them.plies.best).toEqual([]);
  });
  it('reads Brilliant and Great only when they were worked out with the current rules', () => {
    const r = gameReport(game(), analysis({ specialVersion: SPECIAL_VERSION - 1 }), BOOK);
    expect(r.you.plies.brilliant).toEqual([]);
    expect(r.you.plies.great).toEqual([]);
    expect(r.you.plies.best).toEqual([3, 5]);
  });
  it('gives both accuracies and passes chess.com numbers through', () => {
    const r = gameReport(game({ chesscomAccuracy: { player: 77.7, opponent: 55.5 } }), analysis());
    expect(r.you.accuracy).toBe(81.4);
    expect(r.them.accuracy).toBe(64.2);
    expect(r.you.chessCom).toBe(77.7);
    expect(r.them.chessCom).toBe(55.5);
  });
  it('tells the story and finds the turning point from the player\'s winning chance', () => {
    const r = gameReport(game(), analysis());
    expect(r.story).toBe('You stayed ahead or level all game and won when they resigned.');
    expect(r.turn).toEqual({ ply: 4, byYou: false, moveNumber: 2 });
  });
  it('sees the chances from Black\'s side when the player has Black', () => {
    const black = moves([['best', 50], ['blunder', 20], ['best', 15]], false);
    const r = gameReport(game({ playerColor: 'black', result: 'loss', termination: 'checkmate' }), analysis({ moves: black, ledger: [] }));
    expect(r.story).toBe('Move 1, Qd2: your winning chance went from 50% to 15%.');
    expect(r.turn).toEqual({ ply: 2, byYou: true, moveNumber: 1 });
    const d = gameReport(game({ playerColor: 'black', result: 'draw', termination: 'agreement' }), analysis({ moves: black, ledger: [] }));
    expect(d.story).toBe('You saved a draw from a lost position.');
    expect(d.turn).toEqual({ ply: 2, byYou: true, moveNumber: 1 });
    expect(r.you.plies.blunder).toEqual([2]);
  });
  it('picks the player\'s costliest weak spot and ignores the opponent\'s', () => {
    const r = gameReport(game(), analysis());
    // "Allowing a fork" is a move that was not safe: it is filed under Threat?, with the shield
    expect(r.lesson).toEqual({ ply: 11, moveNumber: 6, spot: 'safe.fork', name: 'Allowing a fork' });
  });
  it('gives a tie of cost to the earliest weak spot', () => {
    const r = gameReport(game(), analysis({ ledger: [ev(11, 15, 'safe.fork'), ev(9, 15, 'chance.fork')] }));
    expect(r.lesson).toEqual({ ply: 9, moveNumber: 5, spot: 'chance.fork', name: 'Missing a fork' });
  });
  it('has no lesson when the player has no weak spot in the game', () => {
    expect(gameReport(game(), analysis({ ledger: [] })).lesson).toBeNull();
    expect(gameReport(game(), analysis({ ledger: [ev(7, 12)] })).lesson).toBeNull();
  });
  it('gives nulls and empty lists when the opponent\'s side and chess.com\'s numbers are missing', () => {
    const playerOnly = MOVES.filter((m) => m.isPlayer);
    const r = gameReport(game(), analysis({ opponent: undefined, moves: playerOnly }));
    expect(r.them).toEqual({
      accuracy: null, chessCom: null,
      plies: { brilliant: [], great: [], book: [], best: [], excellent: [], good: [], inaccuracy: [], mistake: [], miss: [], blunder: [] },
    });
    expect(r.you.chessCom).toBeNull();
    expect(r.you.accuracy).toBe(81.4);
  });
  it('does not read an opponent side counted with older rules', () => {
    const old = analysis({ opponent: { version: OPPONENT_VERSION - 1, summary: { accuracy: 10 } } as unknown as GameAnalysis['opponent'] });
    expect(gameReport(game(), old).them.accuracy).toBeNull();
  });
  it('waits for the recount before it reads the opponent side of a game counted with older rules', () => {
    const waiting = analysis({ eventsVersion: EVENTS_VERSION - 1 });
    expect(gameReport(game(), waiting).them.accuracy).toBeNull();
    expect(gameReport(game(), waiting).you.accuracy).toBe(81.4);
  });
  it('shows "–" for a side with no move that has a usable score', () => {
    const unscored = (mine: boolean) => MOVES.map((m) => (m.isPlayer === mine ? { ...m, accuracy: NaN, loss: NaN } : m));
    const r = gameReport(game(), analysis({ moves: unscored(true), summary: { accuracy: 0 } } as unknown as Partial<GameAnalysis>));
    expect(r.you.accuracy).toBeNull();
    expect(r.them.accuracy).toBe(64.2);
    const t = gameReport(game(), analysis({ moves: unscored(false) }));
    expect(t.you.accuracy).toBe(81.4);
    expect(t.them.accuracy).toBeNull();
  });
});

// ----- a lost game: one reason, and everything the card says is about that reason -----

describe('a lost game', () => {
  const lost = (over: Partial<GameRecord> = {}) => game({ result: 'loss', termination: 'checkmate', ...over });
  /** The player's chance: a big mistake at ply 7 that they gave back, then the one that decided the game at ply 11. */
  const SLIP = moves([
    ['best', 50], ['blunder', 80], ['best', 80], ['good', 82], ['best', 82], ['good', 85],
    ['blunder', 40], ['blunder', 90], ['good', 88], ['good', 88], ['blunder', 30], ['good', 30], ['mistake', 5],
  ]);
  const slip = (ledger: LedgerEvent[]) => gameReport(lost(), analysis({ moves: SLIP, ledger }));

  it('has the reason as its headline, and the move that decided it under it', () => {
    const r = slip([ev(11, 58, 'safe.fork')]);
    expect(r.head).toBe('You were winning and it got away');
    expect(r.story).toBe('Move 6, Qd2: your winning chance went from 88% to 30%.');
  });
  it('takes its lesson from that move, even when an earlier one cost more and was given back', () => {
    const r = slip([ev(7, 60, 'chance.fork'), ev(11, 58, 'safe.fork')]);
    expect(r.lesson).toEqual({ ply: 11, moveNumber: 6, spot: 'safe.fork', name: 'Allowing a fork' });
    // the lesson already leads to that move: no second link
    expect(r.turn).toBeNull();
  });
  it('links to that move when its mistake has no kind, and names no other lesson', () => {
    const r = slip([ev(7, 60, 'chance.fork')]);
    expect(r.lesson).toBeNull();
    expect(r.turn).toEqual({ ply: 11, byYou: true, moveNumber: 6 });
  });
  it('that the clock decided says so, and the costliest move stands beside it, not above it', () => {
    const fine = moves([['best', 50], ['good', 55], ['mistake', 45], ['good', 58], ['best', 58], ['good', 60]]);
    const r = gameReport(lost({ termination: 'timeout' }), analysis({ moves: fine, ledger: [ev(3, 10, 'chance.fork')] }));
    expect(r.head).toBe('Only the clock');
    expect(r.story).toBe('Your time ran out with a winning chance of 60%.');
    expect(r.turn).toBeNull();
    expect(r.lesson).toEqual({ ply: 3, moveNumber: 2, spot: 'chance.fork', name: 'Missing a fork', aside: true });
  });
  it('that he gave up while winning blames no move', () => {
    const up = moves([['best', 50], ['blunder', 90], ['best', 90], ['good', 92], ['best', 92], ['good', 93]]);
    const r = gameReport(lost({ termination: 'resignation' }), analysis({ moves: up, ledger: [] }));
    expect(r.head).toBe('You were winning and gave up');
    expect(r.turn).toBeNull();
    expect(r.lesson).toBeNull();
  });
  it('of many small mistakes takes the biggest of them', () => {
    const down = moves([['good', 45], ['good', 45], ['inaccuracy', 33], ['good', 33], ['good', 25], ['good', 25], ['good', 18]]);
    const r = gameReport(lost(), analysis({ moves: down, ledger: [ev(3, 12, 'better.calm'), ev(5, 14, 'safe.fork')] }));
    expect(r.head).toBe('Many small mistakes');
    expect(r.lesson).toMatchObject({ ply: 3, name: 'Weaker calm moves' });
  });
  it('without moves of his keeps the plain sentence', () => {
    const r = gameReport(lost(), analysis({ moves: [], ledger: [] }));
    expect(r.head).toBeNull();
    expect(r.story).toBe('You were behind most of the game and lost by checkmate.');
  });
  it('a won or drawn game has no headline', () => {
    expect(gameReport(game(), analysis()).head).toBeNull();
    expect(gameReport(game({ result: 'draw' }), analysis()).head).toBeNull();
  });
});

describe('the longest think in the report', () => {
  const timed = moves(Array.from({ length: 24 }, () => ['good', 55] as [MoveLabel, number]))
    .map((m) => ({ ...m, loss: 1, secondWin: 54, decided: false, timeSpent: m.ply === 9 ? 70 : 5 })) as MoveRecord[];
  it('is there in any game where it is true (eval/longThink.ts)', () => {
    for (const result of ['win', 'loss', 'draw'] as const) {
      const r = gameReport(game({ result, speed: 'rapid', baseSeconds: 600 }), analysis({ moves: timed }));
      expect(r.think, result).toEqual({ ply: 9, moveNumber: 5, seconds: 70, several: false });
    }
  });
  it('is left out when it is not', () => {
    expect(gameReport(game(), analysis()).think).toBeNull();
  });
});

describe('turningPoint', () => {
  it('finds the biggest swing', () => {
    expect(turningPoint([50, 55, 30, 80, 75], true)?.ply).toBe(3);
  });
  it('returns null when no swing reaches 20', () => {
    expect(turningPoint([50, 60, 41, 55], true)).toBeNull();
    expect(turningPoint([50], true)).toBeNull();
    expect(turningPoint([], true)).toBeNull();
  });
  it('counts a swing of exactly 20', () => {
    expect(turningPoint([50, 30], true)?.ply).toBe(1);
  });
  it('gives a tie to the earliest move', () => {
    expect(turningPoint([50, 25, 50, 25], true)?.ply).toBe(1);
  });
  it('knows whose move it was when the player has White', () => {
    expect(turningPoint([50, 50, 20], true)?.byYou).toBe(false);
    expect(turningPoint([50, 80, 80], true)?.byYou).toBe(true);
  });
  it('knows whose move it was when the player has Black', () => {
    expect(turningPoint([50, 50, 20], false)?.byYou).toBe(true);
    expect(turningPoint([50, 80, 80], false)?.byYou).toBe(false);
  });
  it('gives the move number for an odd and an even ply', () => {
    expect(turningPoint([50, 50, 50, 50, 50, 10], true)).toEqual({ ply: 5, byYou: true, moveNumber: 3 });
    expect(turningPoint([50, 50, 50, 50, 50, 50, 10], true)).toEqual({ ply: 6, byYou: false, moveNumber: 3 });
  });
});

describe('storyOf', () => {
  it('won from a lost position', () => {
    expect(storyOf('won', 'other', [50, 20, 80])).toBe('You turned a lost position around and won.');
  });
  it('won while ahead or level all game', () => {
    expect(storyOf('won', 'other', [50, 40, 90])).toBe('You stayed ahead or level all game and won.');
  });
  it('won a back-and-forth game', () => {
    expect(storyOf('won', 'other', [50, 30, 90])).toBe('A back-and-forth game that you won.');
  });
  it('lost after winning', () => {
    expect(storyOf('lost', 'other', [50, 75, 10])).toBe('You were winning, then let it slip and lost.');
  });
  it('lost while behind most of the game', () => {
    expect(storyOf('lost', 'other', [50, 60, 10])).toBe('You were behind most of the game and lost.');
  });
  it('lost a back-and-forth game', () => {
    expect(storyOf('lost', 'other', [50, 70, 10])).toBe('A back-and-forth game that you lost.');
  });
  it('a draw after winning', () => {
    expect(storyOf('draw', 'other', [50, 20, 75, 50])).toBe('You were winning, but it ended in a draw.');
  });
  it('a draw saved from a lost position', () => {
    expect(storyOf('draw', 'other', [50, 25, 50])).toBe('You saved a draw from a lost position.');
  });
  it('an even draw', () => {
    expect(storyOf('draw', 'other', [50, 30, 70, 50])).toBe('An even game that ended in a draw.');
  });

  it.each<[Ending, string]>([
    ['checkmate', 'You stayed ahead or level all game and won by checkmate.'],
    ['resign', 'You stayed ahead or level all game and won when they resigned.'],
    ['time', 'You stayed ahead or level all game and won on time.'],
    ['left', 'You stayed ahead or level all game and won when they left the game.'],
    ['other', 'You stayed ahead or level all game and won.'],
  ])('a win that ended by %s', (ending, sentence) => {
    expect(storyOf('won', ending, [50, 60, 100])).toBe(sentence);
  });

  it.each<[Ending, string]>([
    ['checkmate', 'You were behind most of the game and lost by checkmate.'],
    ['time', 'You were behind most of the game and lost on time.'],
    ['resign', 'You were behind most of the game and lost.'],
    ['left', 'You were behind most of the game and lost.'],
    ['other', 'You were behind most of the game and lost.'],
  ])('a loss that ended by %s', (ending, sentence) => {
    expect(storyOf('lost', ending, [50, 40, 0])).toBe(sentence);
  });

  it('uses 50 for both ends when there are no chances', () => {
    expect(storyOf('won', 'other', [])).toBe('You stayed ahead or level all game and won.');
    expect(storyOf('lost', 'other', [])).toBe('You were behind most of the game and lost.');
    expect(storyOf('draw', 'other', [])).toBe('An even game that ended in a draw.');
  });
});

describe('nextOf', () => {
  it('jumps to the next move of the list after the one on the board', () => {
    expect(nextOf([3, 9, 15], 0)).toBe(3);
    expect(nextOf([3, 9, 15], 3)).toBe(9);
    expect(nextOf([3, 9, 15], 10)).toBe(15);
  });
  it('wraps round to the first after the last', () => {
    expect(nextOf([3, 9, 15], 15)).toBe(3);
    expect(nextOf([3, 9, 15], 40)).toBe(3);
  });
  it('stays put with an empty list', () => {
    expect(nextOf([], 7)).toBe(7);
  });
});

describe('phasesOf', () => {
  it('gives both sides per phase when both summaries hold it', () => {
    const a = analysis({
      summary: { accuracy: 80, accuracyByPhase: { opening: 91.4, middlegame: 70.2 } },
      opponent: { version: OPPONENT_VERSION, ledger: [], summary: { accuracy: 60, accuracyByPhase: { opening: 88, middlegame: 55, endgame: 40 } } },
    } as unknown as Partial<GameAnalysis>);
    expect(phasesOf(a)).toEqual([
      { phase: 'opening', you: 91.4, them: 88, youMoves: 0, themMoves: 0 },
      { phase: 'middlegame', you: 70.2, them: 55, youMoves: 0, themMoves: 0 },
      { phase: 'endgame', you: null, them: 40, youMoves: 0, themMoves: 0 },
    ]);
  });
  it('shows "–" for a part with fewer than 7 moves', () => {
    const a = analysis({
      summary: { accuracy: 88, accuracyByPhase: { opening: 91.7, middlegame: 93.6, endgame: 65.3 }, movesByPhase: { opening: 11, middlegame: 22, endgame: 6 } },
      opponent: { version: OPPONENT_VERSION, ledger: [], summary: { accuracy: 74, accuracyByPhase: { opening: 73.2, middlegame: 89.9, endgame: 26.9 }, movesByPhase: { opening: 11, middlegame: 22, endgame: 5 } } },
    } as unknown as Partial<GameAnalysis>);
    const rows = phasesOf(a)!;
    expect(rows[0]).toMatchObject({ phase: 'opening', you: 91.7, them: 73.2, youMoves: 11, themMoves: 11 });
    // 6 and 5 moves: each number would rest on one or two moves, so neither is shown
    expect(rows[2]).toEqual({ phase: 'endgame', you: null, them: null, youMoves: 6, themMoves: 5 });
  });
  it('gives nothing when the opponent side is missing or out of date', () => {
    expect(phasesOf(analysis({ summary: { accuracy: 80, accuracyByPhase: { opening: 90 } }, opponent: undefined } as unknown as Partial<GameAnalysis>))).toBeNull();
    expect(phasesOf(analysis({
      summary: { accuracy: 80, accuracyByPhase: { opening: 90 } },
      opponent: { version: -1, ledger: [], summary: { accuracy: 60, accuracyByPhase: { opening: 50 } } },
    } as unknown as Partial<GameAnalysis>))).toBeNull();
  });
  it('gives nothing while the game waits to be counted again with the current rules', () => {
    expect(phasesOf(analysis({
      eventsVersion: EVENTS_VERSION - 1,
      summary: { accuracy: 80, accuracyByPhase: { opening: 90 } },
      opponent: { version: OPPONENT_VERSION, ledger: [], summary: { accuracy: 60, accuracyByPhase: { opening: 50 } } },
    } as unknown as Partial<GameAnalysis>))).toBeNull();
  });
  it('gives nothing when neither side has a phase number', () => {
    expect(phasesOf(analysis({
      summary: { accuracy: 80 },
      opponent: { version: OPPONENT_VERSION, ledger: [], summary: { accuracy: 60 } },
    } as unknown as Partial<GameAnalysis>))).toBeNull();
  });
});

// ----- a game that began from a set-up position: Black moved first, at move 30 (the game's plies 60 to 65) -----

describe('a game from a set-up position', () => {
  const num = numberingOf(BLACK_FIRST_FEN);
  // the player has White; the opponent's blunder on Black's move 31 (ply 62) turns the game
  const SETUP = [
    rec(60, 'best', 50, 50),
    rec(61, 'best', 50, 50),
    rec(62, 'blunder', 50, 85),
    rec(63, 'best', 85, 88),
    rec(64, 'good', 88, 87),
    rec(65, 'mistake', 87, 70),
  ];
  const setup = analysis({ moves: SETUP, ledger: [ev(65, 17, 'safe.fork')], opponent: { version: OPPONENT_VERSION, ledger: [], summary: { accuracy: 60 } } } as unknown as Partial<GameAnalysis>);

  it("marks Book from the page's list of known moves (one entry per move, from the game's first move)", () => {
    const r = gameReport(game(), setup, BOOK, num);
    expect(r.them.plies.book).toEqual([60]);
    expect(r.you.plies.book).toEqual([61]);
    expect(r.them.plies.blunder).toEqual([62]);
  });

  it("names the turning point by the game's own move: Black's move 31, played by the opponent", () => {
    expect(gameReport(game(), setup, undefined, num).turn).toEqual({ ply: 62, byYou: false, moveNumber: 31 });
  });

  it("keeps the biggest lesson on the game's own move", () => {
    expect(gameReport(game(), setup, undefined, num).lesson).toMatchObject({ ply: 65, moveNumber: 33 });
  });

  it('White moved first, at move 12: the turning point is Black\'s move 12 (ply 24)', () => {
    expect(turningPoint([50, 50, 20], true, numberingOf(WHITE_FIRST_FEN))).toEqual({ ply: 24, byYou: false, moveNumber: 12 });
    expect(turningPoint([50, 80, 80], false, numberingOf(WHITE_FIRST_FEN))).toEqual({ ply: 23, byYou: false, moveNumber: 12 });
  });

  it('a normal game is unchanged', () => {
    expect(gameReport(game(), analysis(), BOOK, numberingOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).turn)
      .toEqual(gameReport(game(), analysis(), BOOK).turn);
  });
});
