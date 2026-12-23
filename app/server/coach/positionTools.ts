// The facts about one position, worked out with chess.js and the engine: who is better, what a move does, what each side
// threatens, who attacks a square, and the three looks of the player's own practice.
import { Chess, type Square } from 'chess.js';
import type { TacticTag } from '../../src/contracts/types';
import { ENGINE, MISTAKE_LOSS } from '../../src/contracts/config';
import { mateInOneMoves, nullMoveFen, winningCaptures } from '../../src/core/board';
import { detectTags } from '../../src/core/tags';
import { coveredWords, dangerOn, dangerSentence, pictureOf, pictureWords } from '../../src/core/vision';
import { formatScore, labelFor, scoreFromWin } from '../../src/core/win';
import { TAG_NAMES } from '../../src/eval/names';
import { notationToWords, sanToWords } from '../../src/coach/protocol';
import { checkDanger } from '../vision/verify';
import { describePosition, isSquare, playMove, uciLineToSan } from './check';
import { markPunishingLine } from './drawing';
import { Refusal, SIDE, fenArg, forPlayer, himOf, lineOut, mark, markLines, moveWords, positionResult, r1, strArg, whyLines, type Input, type ToolCtx } from './toolKit';

export async function evaluatePosition(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const lines = await ctx.engine.analyse(fen, ENGINE.exploreNodes, 3);
  markLines(ctx, fen, lines);
  const c = new Chess(fen);
  let win = lines[0]?.win;
  if (!lines.length) win = c.isCheckmate() ? 0 : 50;
  return {
    ...positionResult(fen),
    side_to_move: SIDE(fen),
    winning_chance_for_side_to_move: r1(win ?? 50),
    score_in_pawns_for_side_to_move: formatScore(scoreFromWin(win ?? 50)),
    ...(himOf(ctx) ? { his_winning_chance: forPlayer(ctx, fen, win ?? 50), he_plays: himOf(ctx) } : {}),
    best_moves: lines.map((l) => lineOut(fen, l)),
  };
}

export async function evaluateMoveCore(ctx: ToolCtx, fen: string, moveText: string) {
  const played = playMove(fen, moveText);
  if (!played) throw new Refusal(`${moveText} is not a legal move in this position (${SIDE(fen)} to move).`);
  const before = await ctx.engine.analyse(fen, ENGINE.exploreNodes, 2);
  const after = await ctx.engine.analyse(played.fenAfter, ENGINE.exploreNodes, 1);
  const winBefore = before[0]?.win ?? 50;
  let winAfter: number;
  if (!after.length) winAfter = new Chess(played.fenAfter).isCheckmate() ? 100 : 50;
  else winAfter = 100 - after[0].win;
  const isBest = before[0]?.uci === played.uci;
  const loss = isBest ? 0 : Math.max(0, winBefore - winAfter);
  const label = labelFor(loss, isBest, false);
  const punish = after[0] && loss >= 5 ? after[0].pv : [];
  const tags: TacticTag[] = punish.length ? detectTags(played.fenAfter, punish) : [];
  return { played, before, after, winBefore, winAfter, loss, label, punish, tags };
}

export async function evaluateMove(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const move = strArg(input, 'move', 12)!;
  const e = await evaluateMoveCore(ctx, fen, move);
  markLines(ctx, fen, e.before.slice(0, 1));
  if (e.loss >= MISTAKE_LOSS) mark(ctx, fen, e.played.san, 'bad');
  else if (e.loss < 2) mark(ctx, fen, e.played.san, 'good');
  if (e.punish.length) markPunishingLine(ctx.s.marks ??= {}, e.played.fenAfter, e.punish);
  return {
    fen,
    mover: SIDE(fen),
    move: moveWords(e.played.san),
    winning_chance_for_mover_before: r1(e.winBefore),
    winning_chance_for_mover_after: r1(e.winAfter),
    score_in_pawns_for_mover_before: formatScore(scoreFromWin(e.winBefore)),
    score_in_pawns_for_mover_after: formatScore(scoreFromWin(e.winAfter)),
    lost: r1(e.loss),
    label: e.label,
    engine_best_move: e.before[0] ? moveWords(e.before[0].san) : undefined,
    best_line: e.before[0] ? uciLineToSan(fen, e.before[0].pv, 6).map(moveWords) : [],
    punishing_line: uciLineToSan(e.played.fenAfter, e.punish, 6).map(moveWords),
    trick: e.tags.filter((t) => t !== 'unclear').map((t) => TAG_NAMES[t]),
    what_goes_wrong: e.loss >= 5
      ? whyLines({ fenBefore: fen, uci: e.played.uci, refutation: e.punish, bestLine: e.before[0]?.pv, mine: SIDE(fen) === (himOf(ctx) ?? SIDE(fen)) })
      : undefined,
    position_after: describePosition(e.played.fenAfter),
    fen_after: e.played.fenAfter,
  };
}

const ROLE_WORD: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function threatsFor(fen: string) {
  const caps = winningCaptures(fen).map((c) => {
    const san = playMove(fen, c.uci)?.san ?? c.uci;
    return { ...moveWords(san), wins_about_pawns: c.gain };
  });
  const mates = mateInOneMoves(fen).map((u) => moveWords(playMove(fen, u)?.san ?? u));
  return { captures_that_win_material: caps, checkmate_in_one: mates };
}

/** Pieces the other side can take and come out ahead (the board-vision practice calls them "in danger"), with the whole trade. */
function inDanger(fen: string, viewer: 'white' | 'black') {
  const c = new Chess(fen);
  return dangerOn(fen).map((d) => ({
    side: d.color, piece: d.role, square: d.square,
    taken_by: `${ROLE_WORD[c.get(d.by as Square)!.type]} ${d.by}`,
    protected: d.protected,
    why: notationToWords(dangerSentence(d, fen, viewer)),
  }));
}

/** read_move: the three looks of the player's practice for one move. */
export async function readMove(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const raw = String(input.move ?? '').trim();
  const c = new Chess(fen);
  let uci: string | null = null;
  try {
    const m = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(raw) ? c.move({ from: raw.slice(0, 2), to: raw.slice(2, 4), promotion: raw[4] }) : c.move(raw);
    uci = m.from + m.to + (m.promotion ?? '');
  } catch {
    uci = null;
  }
  const p = uci ? pictureOf(fen, uci) : null;
  if (!p) throw new Refusal(`"${raw}" is not a legal move in this position.`, 'bad_tool_input');
  const viewer = himOf(ctx) ?? SIDE(fen);
  const lines = pictureWords(p, viewer);
  const of = (look: string) => lines.filter((l) => l.look === look).map((l) => notationToWords(l.text));
  // look 2 only when the engine agrees with it, as in the player's practice
  let check: 'ok' | 'check' | 'differs' = 'differs';
  try {
    check = (await checkDanger(ctx.engine, p)).status;
  } catch {
    check = 'differs';
  }
  return {
    move: sanToWords(p.san),
    by: p.mover === viewer ? 'the player' : 'the opponent',
    look_1_attacks: of('attacks'),
    look_2_in_danger: check === 'ok' ? of('danger') : [],
    ...(check === 'ok' ? {} : {
      look_2_note: check === 'check'
        ? 'This move gives check: look 2 is not asked on it. Talk about the check first.'
        : 'The engine sees more in this position than the trades alone, so the board-vision practice does not ask look 2 here. Use list_threats and evaluate_move before saying what is in danger.',
    }),
    look_3_protection: of('protection'),
    attacked_but_safe: coveredWords(p, viewer).map((l) => l.text),
    note: 'These are the words of the board-vision practice. A king is never in danger or protected: when it is attacked, that is check.',
  };
}

export async function listThreats(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const stm = SIDE(fen);
  const other = stm === 'white' ? 'black' : 'white';
  const flipped = nullMoveFen(fen);
  // the opponent's winning captures and mates are threats (drawn red when named)
  const him = himOf(ctx);
  const markThreats = (f: string) => {
    if (!him || SIDE(f) === him) return;
    for (const c of winningCaptures(f)) mark(ctx, f, playMove(f, c.uci)?.san, 'threat');
    for (const u of mateInOneMoves(f)) mark(ctx, f, playMove(f, u)?.san, 'threat');
  };
  markThreats(fen);
  if (flipped) markThreats(flipped);
  return {
    ...positionResult(fen),
    side_to_move: stm,
    [`${stm}_can_play_now`]: threatsFor(fen),
    [`${other}_threatens_next`]: flipped ? threatsFor(flipped) : 'The side to move is in check: the threat is the check itself.',
    in_danger: inDanger(fen, him ?? stm),
    note: 'Trades are played out move by move: taking back, pieces lined up behind, a protector pinned to its queen. Use evaluate_move to confirm a capture really works.',
  };
}

export async function attackersTool(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const sq = input.square;
  if (!isSquare(sq)) throw new Refusal(`"${String(sq)}" is not a square.`, 'bad_tool_input');
  const c = new Chess(fen);
  const occ = c.get(sq as Square);
  const name = (s: string) => `${ROLE_WORD[c.get(s as Square)!.type]} ${s}`;
  return {
    fen,
    square: sq,
    on_square: occ ? `${occ.color === 'w' ? 'white' : 'black'} ${ROLE_WORD[occ.type]}` : 'empty',
    white_pieces_attacking: c.attackers(sq as Square, 'w').map(name),
    black_pieces_attacking: c.attackers(sq as Square, 'b').map(name),
  };
}
