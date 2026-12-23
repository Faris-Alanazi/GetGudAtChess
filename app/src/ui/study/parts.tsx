// The parts of the study board (useStudy.ts), the same on every page that teaches: the column of tools, the score bar,
// Why? and the engine's lines, the moves, and the step buttons. The page puts them in the board frame and the panel.
import { useEffect, type ReactNode } from 'react';
import {
  Bookmark as BookmarkIcon, BookmarkCheck, Cpu, Crosshair, Lightbulb, Repeat2, Star, Undo2,
} from 'lucide-react';
import { BoardTools, RailButton, RailLine } from '../board/BoardTools';
import { EvalBar } from '../board/EvalBar';
import { FullScreenTile } from '../frame/FullScreenTile';
import { MovesPart } from '../frame/MovesPart';
import { reveal } from '../frame/reveal';
import { PANEL_PART, PANEL_SMALL } from '../frame/SidePanel';
import { StepButtons } from '../frame/StepButtons';
import { EngineBox } from '../games/review/parts';
import { HintToggles } from '../hints';
import { cx } from '../kit';
import { firstPlyOf } from '../play/helpers';
import { WHY_PART, WhyButton, WhyLines } from '../why/WhyPanel';
import type { Study } from './useStudy';

/** A tool that is not allowed yet: it keeps its place and says when it opens. */
export function LockedTile({ icon, name, when }: { icon: ReactNode; name: string; when: string }) {
  return (
    <button type="button" disabled title={when} aria-label={`${name}. ${when}`} data-locked
      className="relative flex h-[52px] w-[52px] shrink-0 cursor-not-allowed flex-col items-center justify-center rounded-[10px] border border-line bg-surface text-muted opacity-40">
      <span className="flex h-5 items-center" aria-hidden>{icon}</span>
      <span className="text-[10px] leading-tight" aria-hidden>{name}</span>
    </button>
  );
}

/** The four tools that would give the answer away, locked and in their places. */
export function LockedTools({ when }: { when: string }) {
  return (
    <>
      <LockedTile icon={<Cpu size={17} />} name="Engine" when={when} />
      <LockedTile icon={<Star size={17} />} name="Best" when={when} />
      <LockedTile icon={<Crosshair size={17} />} name="Threat" when={when} />
      <LockedTile icon={<Lightbulb size={17} />} name="Why?" when={when} />
    </>
  );
}

/**
 * The tools, in the same order on every page: Names, Draw, Save, Flip; Engine, Best, Threat, Why?; the page's own;
 * Full screen. While the answer is still to be found, the second group is locked (`locked` says when it opens).
 */
export function StudyRail({ study, locked = 'Opens when the puzzle is over', children }: { study: Study; locked?: string; /** the page's own tools */ children?: ReactNode }) {
  return (
    <BoardTools rail>
      <RailButton icon={study.saved ? <BookmarkCheck size={17} /> : <BookmarkIcon size={17} />} name="Save" on={study.saved}
        title={study.saved ? 'Saved in Bookmarks. Press to remove it.' : 'Save this position to look at later'} onClick={study.toggleSaved} />
      <RailButton icon={<Repeat2 size={17} />} name="Flip" keyHint="F" title="Flip the board (F)" onClick={study.flip} />
      <RailLine />
      {study.open ? (
        <>
          <RailButton icon={<Cpu size={17} />} name="Engine" on={study.engineOn} onClick={study.toggleEngine}
            title={study.engineOn ? 'Turn the engine off' : 'Turn the engine on: its best lines and the score bar'} />
          <HintToggles rail waiting={study.hints.waiting} problem={study.hints.problem} />
          <WhyButton why={study.why} rail />
        </>
      ) : <LockedTools when={locked} />}
      <RailLine />
      {children}
      <FullScreenTile />
    </BoardTools>
  );
}

/** The score bar. It always keeps its place: a quiet empty track while the engine is off or not allowed yet. */
export function StudyEvalBar({ study }: { study: Study }) {
  return (
    <div className={cx('flex w-full transition-opacity', study.engineOn && study.whiteWin === undefined && 'opacity-30')}>
      <EvalBar whiteWin={study.whiteWin} mate={study.mate} orientation={study.bottom} off={!study.engineOn} />
    </div>
  );
}

/** Why?'s lines (when open) and the engine's lines (when on): two blocks for the panel, each with a line under it. */
export function StudyLines({ study }: { study: Study }) {
  // on a small window Why? would open under the part of the panel that is in view, as if pressing it did nothing
  useEffect(() => { if (study.why.open) reveal('[data-why]'); }, [study.why.open]);
  if (!study.open) return null;
  return (
    <>
      {study.why.open && (
        <div className={WHY_PART}><WhyLines why={study.why} /></div>
      )}
      {study.engineOn && (
        <div className={PANEL_PART}>
          <EngineBox fen={study.fen} lines={study.engine.lines} thinking={study.engine.thinking} onPick={study.play} />
        </div>
      )}
    </>
  );
}

/**
 * The moves; after a try of his own, the way back to the page's line. While the answer is still to be found only the
 * moves that are on the board are there: the rest would give it away.
 */
export function StudyMoves({ study, back = 'Back to the answer', head }: {
  study: Study; back?: string; /** what the page puts over the list */ head?: ReactNode;
}) {
  const first = firstPlyOf(study.startFen);
  const known = study.open ? study.steps : study.steps.slice(0, study.at);
  const way = study.astray && (
    <button type="button" onClick={study.backToLine} className={cx(PANEL_SMALL, 'my-1 self-start')} data-back-to-line>
      <Undo2 size={14} aria-hidden /> {back}
    </button>
  );
  return (
    <MovesPart moves={known.map((s, i) => ({ ply: first + i, san: s.san }))} current={study.at > 0 ? first + study.at - 1 : 0}
      onSelect={(p) => study.go(p - first + 1)} head={head || way ? <>{head}{way}</> : undefined} />
  );
}

/**
 * The bar at the bottom of the panel, the same on every study page: the four step buttons as soon as he may step, and
 * the page's own buttons after them. While he still has to find the answer it holds the page's own buttons only, and
 * with none of them there is no bar: a button that does nothing is not there.
 */
export function studyBar(study: Study, own?: ReactNode): ReactNode {
  if (!study.open) return own;
  const steps = <StepButtons at={study.at} last={study.steps.length} go={study.go} />;
  return own ? <><div className="flex w-36 shrink-0 gap-1.5">{steps}</div>{own}</> : steps;
}
