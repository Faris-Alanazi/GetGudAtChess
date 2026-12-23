// Find the square: a square name over the board and in the panel; he clicks that square as fast as he can.
// Right: the square glows green. Wrong: it glows red and the right square green, a little longer.
// Which square comes next, and from which side in Both: picker.ts, from his skills per side (skill.ts). A miss saves
// the square he clicked and brings both squares back soon; a minute without an answer is a time-out.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { BoardHighlight } from '../../board/Board';
import { afterAnswer, FIRST_PICK, nextSquare, type PickReason } from '../../../notation/picker';
import { randomPosition } from '../../../notation/moves';
import { useNotation } from '../../../notation/store';
import { MAX_MS } from '../../../notation/timing';
import type { NotationAnswer } from '../../../notation/types';
import { useApp } from '../../../store/useApp';
import { TapBoard } from '../TapBoard';
import type { Phase } from './drill';
import type { NotationSettings } from './settings';
import { useDrill } from './useDrill';
import { useSkills } from './useSkills';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
/** A real position is kept for this many targets. */
const PER_POSITION = 5;

/** What a drill gives the page's board frame: its board, the target, and the side at the bottom. */
export interface NotationFrame {
  board: ReactNode;
  /** The square or the move to find: "g2", "Qd8". */
  target: string;
  /** Play the move: the move in words. */
  words?: string;
  /** Why this target came now (picker.ts, movePicker.ts): kept on the page for checks, not shown. */
  reason?: string;
  bottom: 'white' | 'black';
  /** Play the move: the side that plays it. */
  toMove?: 'white' | 'black';
  /** paused, asking (the target is on screen and its time counts) or showing (an answer, for a moment). */
  phase: Phase;
  /** Grows each time a target comes on screen: the big target over the board shows again. */
  shown: number;
}

interface Target { square: string; fen: string; orientation: 'white' | 'black'; reason: PickReason }

export function FindSquare({ settings, running, onAnswer, frame }: {
  settings: NotationSettings;
  /** Started and not paused. */
  running: boolean;
  onAnswer: (a: NotationAnswer) => void;
  /** The page's board frame around this drill's board. */
  frame: (parts: NotationFrame) => ReactNode;
}) {
  const games = useApp((s) => s.games);
  const pgns = useMemo(() => games.map((g) => g.pgn), [games]);
  // his skills per side, from every answer so far (this session's too); read when the next square is picked
  const skills = useSkills(useNotation((s) => s.history));
  const skillsNow = useRef(skills);
  skillsNow.current = skills;
  const picker = useRef(FIRST_PICK);
  const count = useRef(0);

  function next(prev?: Target): Target {
    const { prompt, state } = nextSquare(picker.current, skillsNow.current, settings.side);
    picker.current = state;
    const keep = prev && count.current % PER_POSITION !== 0 && settings.position === 'real' && prev.fen !== EMPTY;
    const fen = settings.position === 'empty' ? EMPTY : keep ? prev.fen : randomPosition(pgns, 'both');
    count.current++;
    return { square: prompt.square, fen, orientation: prompt.side, reason: prompt.reason };
  }

  /** No answer for a minute: saved as a time-out (the page pauses). */
  function timedOut(t: Target) {
    onAnswer({ mode: 'square', target: t.square, side: t.orientation, ms: MAX_MS, ok: false, timeout: true, at: Date.now() });
  }

  const d = useDrill<Target, BoardHighlight[]>(running, () => next(), next, timedOut);

  // a settings change, the games coming in, or his saved answers coming in (the first target was picked without them)
  // brings a fresh target
  const loaded = useNotation((s) => s.loaded);
  useEffect(() => {
    count.current = 0;
    d.retarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.side, settings.position, pgns.length, loaded]);

  function tap(sq: string) {
    const got = d.take();
    if (!got) return;
    const { target: t, ms } = got;
    const ok = sq === t.square;
    const timeout = ms >= MAX_MS;
    onAnswer({ mode: 'square', target: t.square, side: t.orientation, ms, ok, at: Date.now(), ...(ok ? {} : { picked: sq }), ...(timeout ? { timeout } : {}) });
    picker.current = afterAnswer(picker.current, { square: t.square, side: t.orientation, reason: t.reason }, { ok, picked: sq, timeout });
    d.show(ok, ok ? [{ square: sq, color: 'green' }] : [{ square: sq, color: 'red' }, { square: t.square, color: 'green' }]);
  }

  const t = d.target;
  return frame({
    board: (
      <div className="nt-board h-full w-full">
        {/* a new board for a new position, so the change makes no move sound: the only sounds are right and wrong */}
        <TapBoard key={t.fen} fen={t.fen} orientation={t.orientation} highlights={d.feedback ?? undefined}
          tappable={d.drill.phase === 'asking'} onTap={tap} />
      </div>
    ),
    target: t.square,
    reason: t.reason,
    bottom: t.orientation,
    phase: d.drill.phase,
    shown: d.drill.shown,
  });
}
