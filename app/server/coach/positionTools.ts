// The facts about one position, worked out with chess.js and the engine: who is better, what a move does, what each side
// threatens, who attacks a square, and the three looks of the player's own practice.
import { Chess, type Square } from 'chess.js';
import type { EngineLine, TacticTag } from '../../src/contracts/types';
import { ENGINE, MISTAKE_LOSS } from '../../src/contracts/config';
import { mateInOneMoves, nullMoveFen, winningCaptures } from '../../src/core/board';
import { wantedOf, whyNot, writeWanted } from '../../src/core/cantPlay';
import { detectTags } from '../../src/core/tags';
import { coveredWords, dangerOn, dangerSentence, pictureOf, pictureWords } from '../../src/core/vision';
import { formatScore, labelFor, scoreFromWin } from '../../src/core/win';
import { TAG_NAMES } from '../../src/eval/names';
import { notationToWords, sanToWords } from '../../src/coach/protocol';
import { checkDanger } from '../vision/verify';
import { describePosition, isSquare, kingHangs, playMove, tidyFen, uciLineToSan, validFen } from './check';
import { markPunishingLine } from './drawing';
import type { CoachEngine } from './nodeEngine';
import { Refusal, SIDE, fenArg, forPlayer, himOf, learn, lineOut, mark, markLines, moveWords, positionResult, r1, strArg, whyLines, type Input, type ToolCtx } from './toolKit';

/**
 * One look of the engine for the coach: half a second on a free computer, but many seconds on a busy one, and he waits for it.
 * So it ends after this time too. The position on the board is always looked at in the same way (three moves), and the engine
 * keeps its last answers: the next tool, and his next question about it, need no new search.
 */
export const LOOK_MS = 2000;
export const lookAt = (engine: CoachEngine, fen: string, lines = 3): Promise<EngineLine[]> => engine.analyse(fen, ENGINE.exploreNodes, lines, undefined, LOOK_MS);

/** The engine looks at what is on his board while Claude reads his words: its answer is there when a tool asks for it. */
export function lookAhead(engine: CoachEngine, fen: string | undefined): void {
  if (fen && validFen(fen) && !kingHangs(fen)) void lookAt(engine, tidyFen(fen)).catch(() => undefined);
}

export async function evaluatePosition(ctx: ToolCtx, input: Input) {
  const fen = fenArg(ctx, input);
  const lines = await lookAt(ctx.engine, fen);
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

/** A move that the board will not take: the coach hears the reason, and may name the move when it passes that on. */
function illegal(ctx: ToolCtx, fen: string, moveText: string): Refusal {
  const w = wantedOf(fen, moveText);
  const why = w && whyNot(fen, w, himOf(ctx) ?? SIDE(fen));
  if (w) learn(ctx.s, writeWanted(w));
  return new Refusal(`${moveText} cannot be played in this position (${SIDE(fen)} to move).${why ? ` Why, said to the player: "${why}" Tell them that, and never tell them to play it.` : ''}`, null);
}

export async function evaluateMoveCore(ctx: ToolCtx, fen: string, moveText: string) {
  const played = playMove(fen, moveText);
  if (!played) throw illegal(ctx, fen, moveText);
  const before = await lookAt(ctx.engine, fen);
  const after = await lookAt(ctx.engine, played.fenAfter, 1);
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
  if (!p) throw illegal(ctx, fen, raw);
  const viewer = himOf(ctx) ?? SIDE(fen);
  const lines = pictureWords(p, viewer);
  const of = (look: string) => lines.filter((l) => l.look === look).map((l) => notationToWords(l.text));
  // look 2 only when the engine agrees with it, as in the player's practice
  let check: 'ok' | 'check' | 'differs' = 'differs';
  try {
    // many small looks, one after the other
    const quick: CoachEngine = { analyse: (f, nodes, lines, only) => ctx.engine.analyse(f, nodes, lines, only, LOOK_MS / 4), close: () => {} };
    check = (await checkDanger(quick, p)).status;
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
