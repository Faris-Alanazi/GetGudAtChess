// Plan: what the opening is about before any line is learned. Why to play it, its weak side in one honest sentence, and
// its three ideas, each a small picture with a few words; the one he presses stands on the big board with its arrows.
import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { START_FEN } from '../../course/trainer';
import { PANEL_GOLD } from '../frame/SidePanel';
import { cx } from '../kit';
import { StudyLines, StudyMoves, useStudy } from '../study';
import { saveAs, type Ctx } from './ctx';
import { CourseFrame } from './frame';
import { MiniBoard, shapesOf } from './parts';

export function Plan({ ctx }: { ctx: Ctx }) {
  const { opening, setTab } = ctx;
  const plans = opening.plans!;
  const [on, setOn] = useState(0);
  const plan = plans[on];
  const end = plan.moves.length;
  const study = useStudy({
    startFen: START_FEN, line: plan.moves, at: end, bottom: opening.side, open: true, save: saveAs(opening),
    marks: (k) => (k === end ? shapesOf(plan.draw) : []),
  });
  const show = (k: number) => {
    if (k !== on) return setOn(k);
    study.backToLine();
    study.go(end);
  };
  // an idea is a picture: which move happened to come last says nothing there
  const asPicture = study.at === end && !study.astray ? { lastMove: undefined } : undefined;
  return (
    <CourseFrame ctx={ctx} study={study} play={asPicture}
      moves={study.astray ? <StudyMoves study={study} back="Back to the idea" /> : undefined}
      controls={<button type="button" className={PANEL_GOLD} onClick={() => setTab('learn')}><BookOpen size={15} aria-hidden /> Learn the lines</button>}>
      <div className="px-3.5 py-2.5" data-plan>
        {opening.why && <p className="text-[15px] leading-snug">{opening.why}</p>}
        {opening.careful && <p className="mt-1.5 text-[13px] text-muted">{opening.careful}</p>}
        <ol className="mt-3 space-y-2">
          {plans.map((p, k) => (
            <li key={p.title}>
              <button type="button" onClick={() => show(k)} aria-pressed={k === on} data-idea={k + 1}
                className={cx('grid w-full grid-cols-[92px_minmax(0,1fr)] gap-3 rounded-lg border p-2 text-left', k === on ? 'border-accent/60 bg-accent/5' : 'border-line/60 hover:bg-raised')}>
                <span className="pointer-events-none block"><MiniBoard sans={p.moves} side={opening.side} draw={p.draw} /></span>
                <span>
                  <span className="block text-[15px] font-semibold leading-snug">{k + 1}. {p.title}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-muted">{p.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <StudyLines study={study} />
    </CourseFrame>
  );
}
