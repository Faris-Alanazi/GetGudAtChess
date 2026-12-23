// Playing from memory on the study board, for Practice, Mixed and Traps. The moves he must find wait for him; the
// others play by themselves. Until the last move the study's tools are locked and nothing gives a move away: no arrows,
// no ideas, no names. A wrong move is a slip: only then the course's own move shows, in its blue, with its idea. When
// the line is over every tool opens on it (practice.test.ts checks this file).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { START_FEN, playNext, startRun, tryMove, type LinePly, type Run } from '../../course/trainer';
import type { BoardProps } from '../board/Board';
import { playSound } from '../board/sounds';
import { reveal } from '../frame/reveal';
import { Segmented, cx } from '../kit';
import { useStudy, type Study } from '../study';
import { COURSE_BRUSH } from './colours';
import { saveAs, type Ctx } from './ctx';
import { arrowOf, moveText, shapesOf } from './parts';

/** How long a move that plays by itself waits. */
const REPLY_MS = 500;
/** What the locked tools say while he plays. */
export const LOCKED = 'Opens when the line is over';

export interface Memory {
  run: Run;
  /** The move on turn, and whether he must find it (else it plays by itself in a moment). */
  turn: LinePly | undefined;
  his: boolean;
  over: boolean;
  study: Study;
  /** What the board does while he plays (nothing special once the line is over). */
  play?: Partial<Pick<BoardProps, 'movable' | 'onMove' | 'shapes'>>;
}

/** `asks`: the moves he must find (0 for the first). `from`: how many moves stand on the board at first. */
export function useMemory({ ctx, plies, asks, from, onOver, wait = REPLY_MS }: {
  ctx: Ctx; plies: LinePly[]; asks: number[]; from: number; onOver: (run: Run) => void; wait?: number;
}): Memory {
  const [run, setRun] = useState(() => startRun(from));
  const over = run.shown >= plies.length;
  const his = !over && asks.includes(run.shown);
  const turn = plies[run.shown];

  useEffect(() => {
    if (over || his) return;
    const t = window.setTimeout(() => setRun(playNext), wait);
    return () => window.clearTimeout(t);
  }, [over, his, run.shown, wait]);

  const tell = useRef(onOver);
  tell.current = onOver;
  const told = useRef(false);
  useEffect(() => {
    if (!over || told.current) return;
    told.current = true;
    tell.current(run);
  }, [over, run]);

  const study = useStudy({
    startFen: START_FEN, line: plies.slice(0, run.shown).map((p) => p.san), at: run.shown,
    bottom: ctx.opening.side, open: over, save: saveAs(ctx.opening),
    marks: (k) => (k > 0 ? shapesOf(plies[k - 1].draw) : []),
  });
  if (over) return { run, turn, his, over, study };
  return {
    run, turn, his, over, study,
    play: {
      movable: his ? (turn.ply % 2 === 1 ? 'white' : 'black') : 'none',
      onMove: (a, b, promotion) => {
        const r = tryMove(plies, run, a + b + (promotion ?? ''));
        if (!r.ok) playSound('error');
        setRun(r.run);
      },
      shapes: run.missed ? [arrowOf(turn.uci, COURSE_BRUSH)] : [],
    },
  };
}

/** One dot for each move he must find: right, with a slip, the one to find now, still to come. */
export function Dots({ asks, run }: { asks: number[]; run: Run }) {
  return (
    <span className="flex shrink-0 gap-1" aria-label={`${asks.filter((i) => i < run.shown).length} of ${asks.length} moves played`}>
      {asks.map((i) => (
        <span key={i} className={cx('h-2.5 w-2.5 rounded-full',
          i < run.shown ? (run.slipped.includes(i) ? 'bg-warn' : 'bg-good') : i === run.shown ? 'bg-accent' : 'bg-line')} />
      ))}
    </span>
  );
}

/** Whose move it is; after a wrong try, the course's move and why. */
export function YourTurn({ m, words = 'Your move' }: { m: Memory; words?: ReactNode }) {
  const { missed } = m.run;
  useEffect(() => { if (missed) reveal('[data-slip]'); }, [missed]);
  return (
    <>
      <p className={cx('mt-1.5 text-[17px] font-bold', !m.his && 'opacity-40')}>{words}</p>
      {missed && m.turn && (
        <div className="cc-fade-in mt-2 rounded-lg border border-info/40 bg-info/10 p-2.5" data-slip>
          <p className="text-[15px]">Not that one. It is <b className="text-info">{moveText(m.turn.ply, m.turn.san)}</b>.</p>
          <p className="mt-1 text-[16px] font-semibold leading-snug">{m.turn.idea}</p>
        </div>
      )}
    </>
  );
}

/** Once the line is over: the move on the board and its idea, as he steps through it. */
export function MoveIdea({ plies, study }: { plies: LinePly[]; study: Study }) {
  const p = plies[study.at - 1];
  if (!p || study.steps[study.at - 1]?.uci !== p.uci) return null;
  return (
    <p className="mt-3 text-[15px] leading-snug" data-move>
      <b>{moveText(p.ply, p.san)}</b> <span className="text-muted">{p.idea}</span>
    </p>
  );
}

/** One line, or Mixed. */
export function KindSwitch({ ctx }: { ctx: Ctx }) {
  return (
    <Segmented small label="One line, or mixed" value={ctx.mixed ? 'mixed' : 'one'} onChange={(v) => ctx.setTab('practice', v === 'mixed')}
      options={[{ value: 'one', label: 'One line' }, { value: 'mixed', label: 'Mixed' }]} />
  );
}

/** The top of a run: one line or mixed, where he is in the run, and a dot for each move he must find. */
export function RunHead({ ctx, asks, run, note }: { ctx: Ctx; asks: number[]; run: Run; note: ReactNode }) {
  // the day chooses for him: always one line
  if (ctx.day) return <div className="flex items-center justify-between gap-3 text-[13px] text-muted"><p className="truncate" data-note>{note}</p><Dots asks={asks} run={run} /></div>;
  return (
    <>
      <div className="flex items-center justify-between gap-2"><KindSwitch ctx={ctx} /><Dots asks={asks} run={run} /></div>
      <p className="mt-2 truncate text-[13px] text-muted" data-note>{note}</p>
    </>
  );
}

/** "A clean run", or how many slips. */
export function RunResult({ slips }: { slips: number }) {
  return slips === 0
    ? <p className="flex items-center gap-2 text-[17px] font-bold text-good"><Check size={18} aria-hidden /> A clean run</p>
    : <p className="text-[17px] font-bold">Done, with {slips} {slips === 1 ? 'slip' : 'slips'}</p>;
}
