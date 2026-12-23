// How a sentence of the coach is read before he sees it, and what the app draws for it: against the board that is shown, the
// moves of the game, and what the tools found out in this talk.
import type { MoveLabel } from '../../src/contracts/types';
import type { SentenceDraw } from '../../src/coach/protocol';
import { checkSentence, normSan, playLine, type CheckContext, type CheckResult } from './check';
import { drawingFor, markOf, marksFromAnalysis, posKey, type DrawContext, type DrawPosition } from './drawing';
import type { GameBits } from './game';
import { numberCheck } from './numbers';
import type { CoachSessionRecord } from './session';

export interface Reader {
  read: (sentence: string) => CheckResult;
  draw: (sentence: string) => SentenceDraw | undefined;
  /** The board the sentence is said about. */
  at: { ply?: number; fen?: string };
}

const letter = (c: 'white' | 'black' | undefined) => c && (c === 'white' ? 'w' : 'b');

/** Which side he has on a board: known for the one that is shown, for the game of the talk and for what the tools brought. */
function himInOf(s: CoachSessionRecord, shown: string[], gameFens: string[], game: GameBits['game']): CheckContext['himIn'] {
  const seen = s.view?.color && posKey(s.view.fen);
  const here = new Set([...shown, ...gameFens].map(posKey));
  return (fen) => {
    const k = posKey(fen);
    return letter(k === seen ? s.view!.color : s.sides?.[k] ?? (here.has(k) ? game?.playerColor : undefined));
  };
}

/** What a sentence of this talk may say. Also for the short note that closes it. */
export function checkContext(s: CoachSessionRecord, b: GameBits): CheckContext {
  const positions = [s.view?.fen, s.board?.fen, ...(s.view?.line?.fens ?? []), s.view?.line?.startFen].filter((x): x is string => !!x);
  const gameFens = (b.parsed?.moves ?? []).flatMap((m) => [m.fenBefore, m.fenAfter]);
  const allowed = new Set(s.allowedSans);
  const counts = new Map<string, number>();
  for (const m of b.parsed?.moves ?? []) {
    const k = normSan(m.san);
    allowed.add(k);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const gameLabels = new Map<string, MoveLabel>();
  for (const r of b.analysis?.moves ?? []) {
    const k = normSan(r.san);
    if (r.isPlayer && r.label && counts.get(k) === 1) gameLabels.set(k, r.label);   // a move without a mark says nothing
  }
  return { positions, knownPositions: [...gameFens, ...s.knownFens], allowedSans: allowed, gameLabels, himIn: himInOf(s, positions, gameFens, b.game) };
}

/** The positions a sentence may be about, from what the coach is showing now. */
function drawPositions(s: CoachSessionRecord, b: GameBits): DrawPosition[] {
  const out: DrawPosition[] = [];
  const view = s.view;
  if (view?.fen) {
    const ply = view.ply;
    const last = ply && b.parsed ? b.parsed.moves[ply - 1] : undefined;
    const came = last && last.fenAfter === view.fen ? last : undefined;
    out.push({
      fen: view.fen,
      ply: came ? ply : undefined,
      cameFrom: came ? { from: came.uci.slice(0, 2), to: came.uci.slice(2, 4), san: came.san, fenBefore: came.fenBefore } : undefined,
    });
    // the position before the last game move: "the better move was ..." is played there
    if (came && ply) out.push({ fen: came.fenBefore, ply: ply - 1 });
    const line = view.line;
    if (line) {
      const r = playLine(line.startFen, line.sans);
      if (r.ok) for (const m of r.moves) out.push({ fen: m.fenAfter, cameFrom: { from: m.from, to: m.to, san: m.san, fenBefore: m.fenBefore } });
    }
  }
  if (s.board?.fen && !out.some((p) => p.fen === s.board!.fen)) out.push({ fen: s.board.fen });
  return out;
}

/** So often a number may stop one answer. It reads only the plainest sentences, but should it ever be wrong, he still gets his answer. */
const NUMBER_STOPS = 2;

/** Made anew before every call to the model: the tools bring new facts, and move the board. */
export function readerFor(s: CoachSessionRecord, b: GameBits): () => Reader {
  const saved = marksFromAnalysis(b.analysis);
  let numberStops = 0;
  return () => {
    const color = s.view?.color ?? b.game?.playerColor;
    const check = checkContext(s, b), numbers = numberCheck(s);
    const draw: DrawContext = {
      positions: drawPositions(s, b),
      mark: (fen, san) => markOf([(s.marks ??= {}), saved], fen, san),
      him: letter(color),
    };
    return {
      read: (x) => {
        const first = checkSentence(x, check);
        const r = numberStops < NUMBER_STOPS ? numbers(x, first) : first;
        if (first.ok && !r.ok) numberStops++;
        return r;
      },
      draw: (x) => {
        try {
          return drawingFor(x, draw);
        } catch {
          return undefined;   // the words stand without a drawing
        }
      },
      at: { ply: s.view?.ply, fen: s.view?.fen },
    };
  };
}
