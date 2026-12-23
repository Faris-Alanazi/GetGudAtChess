// What the coach does on the board next to the talk: go to a move, play a line, draw, ask a question, save a position to
// practise. Everything is checked first and only then sent to the page.
import { Chess, type Square } from 'chess.js';
import type { Drill } from '../../src/contracts/types';
import { DRILL_ACCEPT_WITHIN, ENGINE, MISTAKE_LOSS } from '../../src/contracts/config';
import { mateInOneMoves, nullMoveFen, winningCaptures } from '../../src/core/board';
import { detectTags } from '../../src/core/tags';
import { notationToWords, type Brush } from '../../src/coach/protocol';
import { describePosition, isSquare, normSan, playLine, playMove, uciLineToSan, validFen } from './check';
import { drills, save } from './data';
import { evaluateMoveCore, threatsFor } from './positionTools';
import { Refusal, SIDE, act, fenAt, intArg, moveWords, plyCount, r1, setView, shownFen, strArg, type Input, type ToolCtx } from './toolKit';

const BRUSHES: Brush[] = ['green', 'red', 'blue', 'yellow'];

export async function goToMove(ctx: ToolCtx, input: Input) {
  const n = plyCount(ctx);
  const ply = intArg(input, 'ply', 0, n);
  const fen = fenAt(ctx, ply)!;
  setView(ctx, { fen, ply });
  act(ctx, { type: 'go_to_move', ply, fen });
  const last = ply > 0 ? ctx.parsed!.moves[ply - 1] : undefined;
  return {
    accepted: true,
    board_now: `After move ${last ? `${last.moveNumber}${last.color === 'white' ? '.' : '...'} ${last.san}` : '0 (the start)'}`,
    position: describePosition(fen),
    fen,
  };
}

export async function showLine(ctx: ToolCtx, input: Input) {
  const moves = input.moves;
  if (!Array.isArray(moves) || !moves.length || moves.length > 12 || moves.some((m) => typeof m !== 'string')) {
    throw new Refusal('moves must be a list of 1 to 12 moves.', 'bad_tool_input');
  }
  let start: string;
  let basePly: number | undefined;
  if (input.from_ply !== undefined) {
    basePly = intArg(input, 'from_ply', 0, plyCount(ctx));
    start = fenAt(ctx, basePly)!;
  } else {
    start = shownFen(ctx);
    basePly = ctx.s.view?.line ? ctx.s.view.line.basePly : ctx.s.view?.ply;
  }
  const r = playLine(start, moves as string[]);
  if (!r.ok) {
    throw new Refusal(`Move ${r.index + 1} of the line, ${r.move}, is not legal there. Nothing was shown.`);
  }
  const own = new Set((ctx.parsed?.moves ?? []).map((m) => normSan(m.san)));
  const unseen = r.moves.findIndex((m) => !own.has(normSan(m.san)) && !ctx.s.allowedSans.includes(normSan(m.san)));
  if (unseen >= 0) {
    throw new Refusal(`Move ${unseen + 1} of the line, ${r.moves[unseen].san}, comes from no tool result, so nobody has checked it. Call evaluate_move for the first move of your line and show what it answers. Nothing was shown.`);
  }
  const title = input.title === undefined ? undefined : notationToWords(strArg(input, 'title', 60)!);
  const lm = r.moves.map((m) => ({ uci: m.uci, san: m.san, fen: m.fenAfter }));
  setView(ctx, { fen: start, ply: basePly, line: { startFen: start, basePly, sans: lm.map((m) => m.san), fens: lm.map((m) => m.fen) } });
  act(ctx, { type: 'show_line', startFen: start, ...(basePly === undefined ? {} : { basePly }), ...(title === undefined ? {} : { title }), moves: lm });
  return { accepted: true, shown: lm.map((m) => moveWords(m.san)), he_steps_with: 'Next and Back' };
}

function arrowIsReal(fens: string[], from: string, to: string): boolean {
  for (const f of fens) {
    if (!validFen(f)) continue;
    const c = new Chess(f);
    const p = c.get(from as Square);
    if (!p) continue;
    if (c.attackers(to as Square, p.color).includes(from as Square)) return true;
    const flip = nullMoveFen(f);
    for (const g of flip ? [f, flip] : [f]) {
      try {
        if (new Chess(g).moves({ verbose: true }).some((m) => m.from === from && m.to === to)) return true;
      } catch {
        /* skip */
      }
    }
  }
  return false;
}

export async function draw(ctx: ToolCtx, input: Input) {
  const arrowsIn = (input.arrows ?? []) as unknown[];
  const squaresIn = (input.squares ?? []) as unknown[];
  if (!Array.isArray(arrowsIn) || !Array.isArray(squaresIn) || arrowsIn.length + squaresIn.length === 0 || arrowsIn.length > 8 || squaresIn.length > 8) {
    throw new Refusal('Give 1 to 8 arrows and/or 1 to 8 squares.', 'bad_tool_input');
  }
  const view = ctx.s.view;
  const fens = [shownFen(ctx), ...(view?.line?.fens ?? []), ...(ctx.s.board?.fen ? [ctx.s.board.fen] : [])];
  const color = (c: unknown, d: Brush): Brush => {
    if (c === undefined) return d;
    if (!BRUSHES.includes(c as Brush)) throw new Refusal(`Unknown colour ${String(c)}.`, 'bad_tool_input');
    return c as Brush;
  };
  const arrows = arrowsIn.map((a) => {
    const x = a as Record<string, unknown>;
    if (!isSquare(x.from) || !isSquare(x.to) || x.from === x.to) throw new Refusal(`Arrow ${JSON.stringify(a)} has a bad square.`);
    if (!arrowIsReal(fens, x.from, x.to)) {
      throw new Refusal(`The arrow ${x.from} to ${x.to} is neither a legal move nor an attack in the position shown.`);
    }
    return { from: x.from, to: x.to, color: color(x.color, 'green') };
  });
  const squares = squaresIn.map((q) => {
    const x = q as Record<string, unknown>;
    if (!isSquare(x.square)) throw new Refusal(`"${String(x.square)}" is not a square.`);
    if (x.label !== undefined && (typeof x.label !== 'string' || x.label.length > 3)) throw new Refusal('A label must be at most 3 characters.', 'bad_tool_input');
    return { square: x.square, color: color(x.color, 'yellow'), label: x.label as string | undefined };
  });
  act(ctx, { type: 'draw', arrows, squares, fens: [...new Set(fens)] });
  return { accepted: true, arrows: arrows.length, squares: squares.length };
}

export async function askQuestion(ctx: ToolCtx, input: Input) {
  const kind = input.kind;
  const question = notationToWords(strArg(input, 'question', 200)!);
  const fen = shownFen(ctx);
  if (kind === 'best_move') {
    const lines = await ctx.engine.analyse(fen, ENGINE.exploreNodes, 3);
    if (!lines.length) throw new Refusal('There are no legal moves in this position.');
    const accepted = lines.filter((l) => l.win >= lines[0].win - DRILL_ACCEPT_WITHIN).map((l) => l.uci);
    act(ctx, { type: 'question', kind, question, fen, acceptedUci: accepted, answerSan: lines[0].san });
    return { accepted: true, right_answers: accepted.map((u) => moveWords(playMove(fen, u)!.san)), note: 'The app checks the answer and tells the player.' };
  }
  if (kind === 'threat') {
    const flipped = nullMoveFen(fen);
    if (!flipped) throw new Refusal('The side to move is in check, so the threat is the check itself.');
    const t = threatsFor(flipped);
    const mates = mateInOneMoves(flipped);
    const caps = winningCaptures(flipped).filter((c) => c.gain >= 2).sort((a, b) => b.gain - a.gain);
    const accepted = [...mates, ...caps.map((c) => c.uci)];
    if (!accepted.length) throw new Refusal('There is no clear threat in this position (no checkmate in one and no capture that wins material).');
    act(ctx, { type: 'question', kind, question, fen: flipped, acceptedUci: accepted, answerSan: playMove(flipped, accepted[0])!.san });
    return { accepted: true, threats: t };
  }
  if (kind === 'safe') {
    const move = strArg(input, 'move', 12)!;
    const e = await evaluateMoveCore(ctx, fen, move);
    const safe = e.loss < MISTAKE_LOSS;
    act(ctx, { type: 'question', kind, question, fen, move: e.played.san, safe });
    return { accepted: true, the_move: moveWords(e.played.san), engine_says_safe: safe, lost: r1(e.loss), punishing_line: uciLineToSan(e.played.fenAfter, e.punish, 6).map(moveWords) };
  }
  throw new Refusal('kind must be best_move, threat or safe.', 'bad_tool_input');
}

export async function saveDrill(ctx: ToolCtx, input: Input) {
  let fen: string;
  let ply: number | undefined;
  if (input.ply !== undefined) {
    ply = intArg(input, 'ply', 1, plyCount(ctx));
    fen = ctx.parsed!.moves[ply - 1].fenBefore;
  } else {
    fen = shownFen(ctx);
  }
  const lines = await ctx.engine.analyse(fen, ENGINE.exploreNodes, 2);
  if (!lines.length) throw new Refusal('There are no legal moves in this position.');
  const gap = lines.length > 1 ? lines[0].win - lines[1].win : 100;
  if (gap < MISTAKE_LOSS) {
    throw new Refusal(`The engine does not see one clearly best move here (the top two moves are ${r1(gap)} points apart; at least ${MISTAKE_LOSS} is needed).`);
  }
  const gameId = ctx.game?.id ?? '';
  // a drill keeps the game's own ply, like the drills the app makes from the ledger (Mistakes links to ?ply= with it).
  // Its id starts with "coach:", so the game's list of costly moves never retires it (core/drills.ts reconcileDrills).
  const own = ply !== undefined ? ctx.parsed!.moves[ply - 1].ply : undefined;
  const id = own !== undefined && gameId ? `coach:${gameId}:${own}` : `coach:${Date.now()}`;
  const appId = own !== undefined && gameId ? `${gameId}:${own}` : null;
  const existing = (await drills()).find((d) => d.id === id || d.id === appId);
  if (existing) return { accepted: true, already_saved: true, best_move: moveWords(existing.bestSan) };
  const ev = own !== undefined ? ctx.analysis?.ledger.find((e) => e.ply === own) : undefined;
  const now = Date.now();
  const drill: Drill = {
    id, kind: 'mistake', fen, sideToMove: SIDE(fen),
    acceptedUci: lines.filter((l) => l.win >= lines[0].win - DRILL_ACCEPT_WITHIN).map((l) => l.uci),
    bestSan: lines[0].san,
    playedSan: ply !== undefined ? ctx.parsed!.moves[ply - 1].san : '',
    cause: ev?.cause ?? 'quiet_mistake',
    tags: ev?.tags ?? detectTags(fen, lines[0].pv),
    gameId, ply: own ?? 0, createdAt: now, box: 0, dueAt: now, attempts: 0, correct: 0,
  };
  await save('drills', drill);
  act(ctx, { type: 'drill_saved', drill });
  return { accepted: true, best_move: moveWords(drill.bestSan) };
}
