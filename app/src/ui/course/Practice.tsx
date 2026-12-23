// Practice: his side of the opening from memory. One line at a time: the lines whose day has come first (a learned line
// comes back after 7, 21, 60 and 120 days), then the ones he has begun. Or Mixed (Mixed.tsx): the other side chooses.
// Nothing gives a move away while he plays (memory.tsx); the next line waits for his press. As a part of today's 30
// minutes it goes on over all his openings, until its minutes are over (then the frame has the way to the next part).
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, ChevronRight, RotateCcw, Shuffle } from 'lucide-react';
import { lineById } from '../../course/lines';
import { repliesOf } from '../../course/groups';
import { lineAfter } from '../../course/shelf';
import { useCourse } from '../../course/store';
import { afterRun, asksOf, lineState, pliesOf, progressLabel } from '../../course/trainer';
import type { CourseProgress } from '../../course/types';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART } from '../frame/SidePanel';
import { cx } from '../kit';
import { useEnter } from '../kit/keys';
import { StudyLines, StudyMoves, studyBar } from '../study';
import { DayNext } from '../train/day';
import { isOut, type Ctx } from './ctx';
import { CourseFrame } from './frame';
import { LineList, showLines } from './LineList';
import { LOCKED, MoveIdea, RunHead, RunResult, YourTurn, useMemory } from './memory';
import { Mixed } from './Mixed';
import { movesText } from './parts';

export function Practice({ ctx }: { ctx: Ctx }) {
  const [round, setRound] = useState(0);
  const again = () => setRound((r) => r + 1);
  // the lines stay folded while he plays: their names tell what the other side will play
  const [listed, setListed] = useState(false);
  return ctx.mixed
    ? <Mixed key={`mixed ${round}`} ctx={ctx} onAgain={again} />
    : <OneLine key={`${ctx.lineId} ${round}`} ctx={ctx} onAgain={again} listed={listed} onList={() => setListed(true)} />;
}

function OneLine({ ctx, onAgain, listed, onList }: { ctx: Ctx; onAgain: () => void; listed: boolean; onList: () => void }) {
  const { day, opening, tree, ids, progress, lineId, setLineId, openLine, setTab } = ctx;
  const line = lineById(lineId)!;
  const plies = useMemo(() => pliesOf(line), [line]);
  const from = opening.reached.length;
  const asks = useMemo(() => asksOf(plies, from), [plies, from]);
  const finishRun = useCourse((s) => s.finishRun);
  const saveError = useCourse((s) => s.error);
  const [saved, setSaved] = useState<CourseProgress | null>(null);
  const m = useMemory({ ctx, plies, asks, from, onOver: (run) => { void finishRun(lineId, run.slips).then(setSaved); } });

  const now = Date.now();
  const step = day && m.over ? day.after(lineId) : null;
  const next = day ? step : lineAfter(ids, lineId, progress, now);
  const goNext = step ? () => day!.go(step)
    : !next ? () => setTab('practice', true)
      : next.how === 'learn' ? () => { openLine(next.lineId); setTab('learn'); }
        : () => setLineId(next.lineId);
  const NextIcon = !next ? Shuffle : next.how === 'learn' ? BookOpen : ChevronRight;
  // the day may go on in another of his openings: then its name says so
  const nextName = !next ? 'Mixed practice' : step && step.opening !== opening ? `Next line: ${step.opening.title}` : next.how === 'learn' ? 'Learn the next line' : 'Next line';
  // after a slip, or while this line is not learned and no other one waits to be practised: once more
  const learned = /learned|due/.test(lineState(saved ?? progress[lineId], now));
  const more = m.run.slips > 0 || (!learned && next?.how !== 'practise');
  // the day: its minutes are over, or no line waits any more
  const out = isOut(ctx);
  const end = !!day && !next && !more;
  const gold = out || end ? null : more ? onAgain : goNext;
  useEnter(m.over ? gold : null);

  // unfolded first, then brought into view
  const show = () => { flushSync(onList); showLines(); };
  return (
    <CourseFrame ctx={ctx} study={m.study} play={m.play} locked={LOCKED} onLines={show}
      moves={<StudyMoves study={m.study} back="Back to the line" />}
      controls={studyBar(m.study, m.over && (
        <>
          {!out && (next || !day) && <button type="button" className={gold === goNext ? PANEL_GOLD : PANEL_BAR} onClick={goNext}><NextIcon size={15} aria-hidden /> {nextName}</button>}
          <button type="button" className={cx(gold === onAgain ? PANEL_GOLD : PANEL_BAR, gold === goNext && 'order-first')} onClick={onAgain}><RotateCcw size={14} aria-hidden /> Again</button>
          {end && !out && <DayNext part="openings" finished panel />}
        </>
      ))}>
      <div className={PANEL_PART} data-practice>
        <RunHead ctx={ctx} asks={asks} run={m.run} note={m.over ? movesText(repliesOf(tree, lineId)) : progressLabel(progress[lineId], now)} />
        {!m.over ? <YourTurn m={m} /> : (
          <div className="cc-fade-in mt-2" data-done>
            <RunResult slips={m.run.slips} />
            {saved && <p className="mt-1 text-sm text-muted">{afterRun(saved, m.run.slips, now)}</p>}
            <MoveIdea plies={plies} study={m.study} />
          </div>
        )}
        {saveError && <p className="mt-2 text-sm text-bad">{saveError}</p>}
      </div>
      <StudyLines study={m.study} />
      {m.over || listed
        ? <LineList ctx={ctx} current={lineId} onPick={(id) => (id === lineId ? onAgain() : setLineId(id))} />
        : (
          <button type="button" onClick={show} aria-expanded={false} data-show-lines className="flex min-h-10 w-full items-center gap-1.5 px-3 text-left text-[13px] text-muted hover:text-ink">
            <ChevronRight size={14} aria-hidden /> Another line
          </button>
        )}
    </CourseFrame>
  );
}
