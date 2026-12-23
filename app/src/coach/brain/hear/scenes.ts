// The four small positions the sentences of the hearing tests were said about (phrases.build.json, phrases.score.json).
import { load, uciToSan } from '../../../core/board';
import type { Ask, LessonMoment, MomentKind } from '../moments';
import type { Ear } from './types';

const at = (color: 'white' | 'black', ask: Ask, kind: MomentKind, fenBefore: string, uci: string, fenAfter: string, prev: { fen: string; uci: string }, refutation: string[], best: string): LessonMoment => ({
  gameId: 'g', ply: 10, moveNumber: 5, color, san: uciToSan(fenBefore, uci)!, uci, fenBefore, fenAfter, prev: { ...prev, san: uciToSan(prev.fen, prev.uci)! },
  kind, ask, why: { kind: 'loses_material', steps: [] } as unknown as LessonMoment['why'], cost: 30, winBefore: 50, winAfter: 20,
  best: { uci: best, san: uciToSan(fenBefore, best)!, line: [best] }, refutation, decided: false, lines: [],
});

export const SCENES: Record<'A' | 'B' | 'C' | 'D', LessonMoment> = {
  /** He is Black and takes on d5 with the knight; White takes on f7. */
  A: at('black', 'reply', 'unsafe', 'r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 5', 'f6d5', 'r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6',
    { fen: 'r1bqkb1r/ppp2ppp/2n2n2/3pp1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5', uci: 'e4d5' }, ['g5f7', 'e8f7', 'd1f3'], 'c6a5'),
  /** He is Black, White wants checkmate on f7, and he plays the knight out. */
  B: at('black', 'threat', 'threat', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g8f6', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3', uci: 'd1h5' }, ['h5f7'], 'g7g6'),
  /** He is White and castles; Nxe5 won a pawn, or more. */
  C: at('white', 'move', 'chance', 'rn1qkbnr/ppp2pp1/3p3p/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5', 'e1g1', 'rn1qkbnr/ppp2pp1/3p3p/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQ1RK1 b kq - 1 5',
    { fen: 'rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 0 4', uci: 'h7h6' }, ['b8c6', 'h2h3'], 'f3e5'),
  /** He is White and takes the pawn on e5; the queen comes to g5. */
  D: at('white', 'reply', 'unsafe', 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'f3e5', 'r1bqkbnr/pppp1ppp/8/4N3/2BnP3/8/PPPP1PPP/RNBQK2R b KQkq - 0 4',
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', uci: 'c6d4' }, ['d8g5', 'e5f7', 'g5g2'], 'f3d4'),
};

/** Where a sentence was said: "A.mind", "C.show_fear", "test", "why". */
export function earAt(where: string): Ear {
  const [scene, q] = where.split('.') as ['A', string | undefined];
  if (!q) return { stage: where as 'test' | 'why', me: 'black', m: SCENES.A, ...(where === 'test' ? { ask: 'safe' as const } : {}), undo: true, sees: { fen: SCENES.A.fenAfter, last: 'd5' } };
  const m = SCENES[scene];
  return { stage: q === 'mind' ? 'mind' : q === 'find' ? 'find' : 'show', me: m.color, m, ...(q === 'show_fear' ? { fear: true } : {}), undo: true };
}

export const sanIn = (fen: string, uci: string): string | null => (load(fen) ? uciToSan(fen, uci) : null);
