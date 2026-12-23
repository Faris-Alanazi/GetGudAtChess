// What the saved analysis knows about a game: the overview with the one reason it was lost, and one move in full.
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { MISTAKE_LOSS } from '../../src/contracts/config';
import { goodMoment } from '../../src/coach/brain/moments';
import { markReason } from '../../src/core/marks';
import { followBook } from '../../src/core/openings';
import { specialsOf } from '../../src/core/special';
import { formatScore, scoreFromWin } from '../../src/core/win';
import { leftCourseIn } from '../../src/course/inGame';
import { whyLost } from '../../src/eval/losses';
import { lossMove, lossStory } from '../../src/eval/lossWords';
import { TAG_NAMES } from '../../src/eval/names';
import { serverBook } from './book';
import { describePosition, uciLineToSan } from './check';
import { markPunishingLine } from './drawing';
import { gameRow } from './findGames';
import { kindName, wentWrong } from './findMistakes';
import { Refusal, intArg, lineOut, mark, markLines, moveWords, plyCount, r1, stepOfPly, type Input, type ToolCtx } from './toolKit';

/** Why a lost game was lost: the sentence of the game's report, so the coach never gives another reason, and its move in full. */
function lossOut(ctx: ToolCtx, g: GameRecord, a: GameAnalysis) {
  const why = whyLost(g, a);
  if (!why) return {};
  const { head, text } = lossStory(why);
  const move = lossMove(why);
  const rec = move?.event && a.moves.find((m) => m.ply === move.ply);
  const steps = rec && wentWrong(rec, move.event);
  return {
    why_he_lost: {
      his_report_says: `${head}. ${text}`,
      ...(move ? {
        the_move: {
          ply: stepOfPly(ctx, move.ply), move_number: move.moveNumber, ...moveWords(move.san),
          ...(move.event?.bestSan ? { better_move: moveWords(move.event.bestSan) } : {}), ...(steps ? { what_went_wrong: steps } : {}),
        },
      } : {}),
    },
  };
}

const WELL = { brilliant: 'a Brilliant move', great: 'a Great move', mate: 'checkmate', found: 'a winning move they found' } as const;
function didWell(ctx: ToolCtx, a: GameAnalysis) {
  const good = goodMoment(a);
  if (!good) return {};
  const what = good.what === 'stopped' ? `it stopped a threat: the opponent threatened ${good.about!.replace(/^your /, "the player's ")}`
    : good.what === 'steady' ? `the last of ${good.n} moves in a row without a mistake` : WELL[good.what];
  // the move as the game has it: the praise writes Black's moves with dots
  const san = a.moves.find((m) => m.ply === good.ply)!.san;
  return { he_did_well: { ply: stepOfPly(ctx, good.ply), move_number: good.moveNumber, ...moveWords(san), what } };
}

function leftCourseOut(g: GameRecord) {
  const left = leftCourseIn(g);
  return left ? {
    left_the_openings_course: {
      opening: left.opening.title, ply: left.ply, move_number: Math.ceil(left.ply / 2), he_played: moveWords(left.san),
      the_course_plays: moveWords(left.course.san), because: left.course.idea,
    },
  } : {};
}

export async function gameOverview(ctx: ToolCtx) {
  if (!ctx.game) throw new Refusal('No game is open in this session.', 'bad_tool_input');
  const g = ctx.game;
  const a = ctx.analysis;
  const { why_he_lost: _w, the_move: _m, ...row } = gameRow(g, { analyses: a ? { [g.id]: a } : {}, book: serverBook(), now: Date.now() });
  const base = { ...row, time_control: g.timeControl, half_moves: g.plyCount };
  if (!a) return { ...base, note: 'Not analysed yet: no engine facts about this game.', ...leftCourseOut(g) };
  for (const e of a.ledger) {
    mark(ctx, e.fenBefore, e.bestSan, 'good');
    if (e.cost >= MISTAKE_LOSS) mark(ctx, e.fenBefore, e.playedSan, 'bad');
  }
  const mistakes = [...a.ledger].sort((x, y) => y.cost - x.cost).map((e) => ({
    ply: stepOfPly(ctx, e.ply),
    move_number: Math.ceil(e.ply / 2),
    he_played: moveWords(e.playedSan),
    better_move: e.bestSan ? moveWords(e.bestSan) : undefined,
    kind: e.spot,
    kind_of_mistake: kindName(e),
    winning_chance_lost: r1(e.cost),
    trick: e.tags.filter((t) => t !== 'unclear').map((t) => TAG_NAMES[t]),
    phase: e.phase,
    clock: e.clockState,
    opponent_missed_the_punishment: e.unpunished ?? false,
  }));
  const opponentErrors = a.moves
    .filter((m) => !m.isPlayer && m.loss >= MISTAKE_LOSS)
    .map((m) => ({ ply: stepOfPly(ctx, m.ply), move_number: m.moveNumber, opponent_played: moveWords(m.san), better_move: m.bestSan ? moveWords(m.bestSan) : undefined, lost: r1(m.loss) }));
  return {
    ...base,
    ...(g.chesscomAccuracy ? { chesscom_accuracy_for_him: r1(g.chesscomAccuracy.player), accuracy_note: 'Ours is the average quality of his moves, on a 0 to 100 scale that reads like the big chess sites; this app\'s own estimate. A move played in an already lost position counts less, so shuffling on in a hopeless game does not read as near-perfect. Chess.com uses its own private formula, so the two can differ by a few points.' } : {}),
    ...lossOut(ctx, g, a),
    ...didWell(ctx, a),
    ...leftCourseOut(g),
    who_made_the_first_big_mistake: a.summary.firstBigMistakeBy ?? 'nobody',
    his_costly_moves_biggest_first: mistakes,
    opponent_big_mistakes: opponentErrors,
  };
}

export async function moveDetails(ctx: ToolCtx, input: Input) {
  const n = plyCount(ctx);
  const ply = intArg(input, 'ply', 1, n);
  const pm = ctx.parsed!.moves[ply - 1];
  // the saved analysis names the move by the game's own ply (larger for a game from a set-up position)
  const rec = ctx.analysis?.moves.find((m) => m.ply === pm.ply);
  const ev = ctx.analysis?.ledger.find((e) => e.ply === pm.ply);
  const out: Record<string, unknown> = {
    ply,
    move_number: pm.moveNumber,
    played_by: ctx.game && pm.color === ctx.game.playerColor ? 'the player' : 'the opponent',
    color: pm.color,
    move: moveWords(pm.san),
    position_before: describePosition(pm.fenBefore),
    fen_before: pm.fenBefore,
    fen_after: pm.fenAfter,
  };
  if (!rec) return { ...out, analysed: false };
  // the mark the board shows (GameView): Book for a known opening move, then a saved Brilliant or Great, then the label
  const book = serverBook();
  const inBook = book ? followBook(book, ctx.parsed!.moves.map((m) => m.fenAfter))[ply - 1] : undefined;
  const special = specialsOf(ctx.analysis).get(rec.ply);
  const shown = inBook?.book ? 'book' : special ?? rec.label;
  const reason = inBook?.book
    ? `A known opening move${inBook.name ? `: ${inBook.name}` : ''}.`
    : special ? markReason(rec, special) : rec.label === 'miss' ? markReason(rec) : undefined;
  mark(ctx, pm.fenBefore, rec.bestSan, 'good');
  markLines(ctx, pm.fenBefore, rec.lines ?? []);
  if (rec.loss >= MISTAKE_LOSS) {
    mark(ctx, pm.fenBefore, pm.san, 'bad');
    if (rec.refutation?.length) markPunishingLine(ctx.s.marks ??= {}, pm.fenAfter, rec.refutation);
  }
  return {
    ...out,
    winning_chance_for_mover_before: r1(rec.winBefore),
    winning_chance_for_mover_after: r1(rec.winAfter),
    score_in_pawns_for_mover_before: formatScore(scoreFromWin(rec.winBefore)),
    score_in_pawns_for_mover_after: formatScore(scoreFromWin(rec.winAfter)),
    lost: r1(rec.loss),
    label: shown,
    ...(reason ? { mark_reason: reason } : {}),
    engine_best_move: rec.bestSan ? moveWords(rec.bestSan) : undefined,
    engine_lines_before: (rec.lines ?? []).map((l) => lineOut(pm.fenBefore, l)),
    punishing_line_after_his_move: rec.refutation ? uciLineToSan(pm.fenAfter, rec.refutation, 6).map(moveWords) : [],
    time_spent_seconds: rec.timeSpent,
    clock_state: rec.clockState,
    ...(ev ? { kind: ev.spot, kind_of_mistake: kindName(ev) } : {}),
    trick: ev ? ev.tags.filter((t) => t !== 'unclear').map((t) => TAG_NAMES[t]) : undefined,
    what_went_wrong: rec.loss >= 5 ? wentWrong(rec, ev) : undefined,
  };
}
