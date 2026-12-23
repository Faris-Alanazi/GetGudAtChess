import { load } from '../core/board';

/** A line's score from White's side: +0.4, −1.2, M3, −M3 (the engine scores from the side to move). */
export function lineScore(l: { cp?: number; mate?: number }, toMove: 'w' | 'b'): string {
  const flip = toMove === 'w' ? 1 : -1;
  if (l.mate !== undefined) {
    const m = l.mate * flip;
    return `${m < 0 ? '−' : ''}M${Math.abs(m)}`;
  }
  const c = (l.cp ?? 0) * flip;
  const p = (Math.sign(c) * Math.round(Math.abs(c) / 10)) / 10;
  if (Math.abs(p) < 0.05) return '0.0';
  return `${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}`;
}

/** The first `max` moves of a line as SAN with move numbers; stops at the first move it cannot play. */
export function linePreview(fen: string, pv: string[], max: number): string {
  const chess = load(fen);
  if (!chess) return '';
  const out: string[] = [];
  for (const [i, uci] of pv.slice(0, max).entries()) {
    const white = chess.turn() === 'w';
    const no = chess.moveNumber();
    let san: string;
    try {
      san = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
    } catch {
      break;
    }
    out.push(white ? `${no}. ${san}` : i === 0 ? `${no}... ${san}` : san);
  }
  return out.join(' ');
}
