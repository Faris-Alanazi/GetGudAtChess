// Play the move: a move over the board and in the panel ("Qd8", "Queen to d8"); he plays it as fast as he can.
// Right: the piece stays and its square glows green. Wrong: the piece goes back, the square he chose glows red, and
// the right square glows green with an arrow from the right piece.
// The moves are moves he played in his games, leaning on his weak squares and slowest pieces (movePicker.ts); Both
// gives more moves to the side he is slower with. A miss saves the move he played; a minute without one is a time-out.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import type { Color } from '../../../contracts/types';
import type { BoardHighlight, BoardShape } from '../../board/Board';
import { Board } from '../../board/Board';
import { sanOf, type PickedMove } from '../../../notation/moves';
import {
  anyMove, gameMoves, MOVE_NO_REPEAT, moveBlackShare, pickMoveTarget, pieceNeeds, samplePool,
  type MoveCandidate, type MoveReason, type RecentMove,
} from '../../../notation/movePicker';
import { weakness } from '../../../notation/skill';
import { useNotation } from '../../../notation/store';
import { MAX_MS } from '../../../notation/timing';
import { moveWords } from '../../../notation/words';
import type { NotationAnswer, PieceName } from '../../../notation/types';
import { useApp } from '../../../store/useApp';
import type { NotationFrame } from './FindSquare';
import type { NotationSettings } from './settings';
import { useDrill } from './useDrill';
import { useSkills } from './useSkills';

/** The moves of this many of his games, drawn afresh for each prompt. */
const GAMES_PER_PROMPT = 12;
/** At most this many games not seen before are read per prompt (a few ms each), so the next move never waits long;
 *  the others join in later prompts. */
const NEW_GAMES_PER_PROMPT = 3;

interface Target { fen: string; move: PickedMove; piece: PieceName; turn: 'white' | 'black'; key: number; reason: MoveReason }
/** What the board shows while an answer is shown. */
interface Shown { highlights: BoardHighlight[]; shapes?: BoardShape[]; fen?: string; lastMove?: [string, string] }

/** The position after a move, or null when the move cannot be played. */
function fenAfter(fen: string, from: string, to: string, promotion?: string): string | null {
  try {
    const c = new Chess(fen);
    c.move({ from, to, promotion });
    return c.fen();
  } catch {
    return null;
  }
}

export function PlayMove({ settings, running, onAnswer, frame }: {
  settings: NotationSettings;
  running: boolean;
  onAnswer: (a: NotationAnswer) => void;
  frame: (parts: NotationFrame) => ReactNode;
}) {
  const games = useApp((s) => s.games);
  const pgns = useMemo(() => games.map((g) => g.pgn), [games]);
  const history = useNotation((s) => s.history);
  const skills = useSkills(history);
  // read when the next move is picked (the latest answers)
  const now = useRef({ history, skills });
  now.current = { history, skills };
  /** Each game's moves, worked out once. */
  const movesOf = useRef(new Map<string, MoveCandidate[]>());
  /** The last prompts: no position or move again within 20, no third in a row with the same piece. */
  const recent = useRef<RecentMove[]>([]);

  function next(): Target {
    const { history: h, skills: sk } = now.current;
    const side: Color = settings.side === 'both' ? (Math.random() < moveBlackShare(h) ? 'black' : 'white') : settings.side;
    let budget = NEW_GAMES_PER_PROMPT;
    const pool = samplePool(pgns, (pgn) => {
      let m = movesOf.current.get(pgn);
      if (!m) {
        if (budget-- <= 0) return [];
        movesOf.current.set(pgn, (m = gameMoves(pgn)));
      }
      return m;
    }, GAMES_PER_PROMPT, Math.random);
    const needs = { square: (sq: string) => weakness(sk[side], sq), piece: pieceNeeds(h, side) };
    const p = pickMoveTarget({ pool, side, recent: recent.current, needs, rnd: Math.random })
      ?? anyMove(pgns, side, recent.current, Math.random);
    recent.current = [...recent.current, { fen: p.fen, san: p.move.san, piece: p.piece }].slice(-MOVE_NO_REPEAT);
    return { fen: p.fen, move: p.move, piece: p.piece, turn: side, key: Math.random(), reason: p.reason };
  }

  /** No move for a minute: saved as a time-out (the page pauses). */
  function timedOut(t: Target) {
    onAnswer({ mode: 'move', target: t.move.san, side: t.turn, ms: MAX_MS, ok: false, timeout: true, at: Date.now(), piece: t.piece });
  }

  const d = useDrill<Target, Shown>(running, next, next, timedOut);

  // a new side, the games coming in, or his saved answers coming in (they say what he needs) brings a fresh move
  const loaded = useNotation((s) => s.loaded);
  useEffect(() => {
    d.retarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.side, pgns.length, loaded]);

  function move(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') {
    const got = d.take();
    if (!got) return;
    const { target: t, ms } = got;
    const m = t.move;
    const played = sanOf(t.fen, from, to, promotion);
    const ok = played === m.san;
    const timeout = ms >= MAX_MS;
    onAnswer({
      mode: 'move', target: m.san, side: t.turn, ms, ok, at: Date.now(), piece: t.piece,
      ...(ok ? {} : { picked: played ?? `${from}${to}` }), ...(timeout ? { timeout } : {}),
    });
    if (ok) {
      // the piece stays where he put it (the board shows the position after the move)
      d.show(true, { highlights: [{ square: to, color: 'green' }], fen: fenAfter(t.fen, from, to, promotion) ?? undefined, lastMove: [from, to] });
      return;
    }
    // the right square in green; red on the square he chose (on his piece instead when it went to the right square)
    const wrong = to === m.to ? from : to;
    d.show(false, {
      highlights: [{ square: wrong, color: 'red' }, { square: m.to, color: 'green' }],
      shapes: [{ orig: m.from, dest: m.to, brush: 'green' }],
    });
  }

  const t = d.target;
  const shown = d.feedback;
  return frame({
    board: (
      <div className="nt-board h-full w-full">
        {/* a new board for each position, so the change makes no move sound: the only sounds are right and wrong */}
        <Board
          key={t.key}
          fen={shown?.fen ?? t.fen}
          orientation={t.turn}
          lastMove={shown?.lastMove}
          movable={d.drill.phase === 'asking' ? t.turn : 'none'}
          highlights={shown?.highlights}
          shapes={shown?.shapes}
          onMove={move}
        />
      </div>
    ),
    target: t.move.san,
    words: moveWords(t.move.san),
    reason: t.reason,
    bottom: t.turn,
    toMove: t.turn,
    phase: d.drill.phase,
    shown: d.drill.shown,
  });
}
