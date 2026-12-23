// Mixed practice, about five minutes: the other side chooses its replies as often as people worldwide play them, so he
// never knows which line comes (course/mixed.ts). Which line it was shows only when it is over; the next one waits for
// his press. At the end: how many of his moves he knew, and the lines with a slip, each a press away from Learn.
import { useMemo, useState } from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { groupOf, repliesOf } from '../../course/groups';
import { drawRun, mixedPool, type MixedLine } from '../../course/mixed';
import { useCourse } from '../../course/store';
import { START_FEN, afterRun, asksOf, expandLine, type LinePly, type Run } from '../../course/trainer';
import type { CourseProgress } from '../../course/types';
import { knownWorld } from '../../explorer/useWorld';
import { PANEL_GOLD, PANEL_PART } from '../frame/SidePanel';
import { useEnter } from '../kit/keys';
import { StudyLines, StudyMoves, studyBar, useStudy } from '../study';
import { saveAs, type Ctx } from './ctx';
import { CourseFrame } from './frame';
import { groupName } from './LineList';
import { KindSwitch, LOCKED, MoveIdea, RunHead, RunResult, YourTurn, useMemory } from './memory';
import { moveText, movesText } from './parts';

interface Done {
  lineId: string;
  plies: LinePly[];
  asks: number;
  run: Run;
}

export function Mixed({ ctx, onAgain }: { ctx: Ctx; onAgain: () => void }) {
  const { opening, ids, progress } = ctx;
  // drawn once, when the run starts
  const [{ lines, all }] = useState(() => {
    const pool = mixedPool(ids, progress);
    return { lines: drawRun(opening, pool.ids, knownWorld), all: pool.all ? 0 : pool.ids.length };
  });
  const [at, setAt] = useState(0);
  const [done, setDone] = useState<Done[]>([]);
  if (at >= lines.length) return <Summary ctx={ctx} done={done} onAgain={onAgain} />;
  return (
    <OneOfMany key={at} ctx={ctx} line={lines[at]} n={at + 1} of={lines.length}
      note={at > 0 ? '' : `The other side plays what people worldwide play.${all ? ` From the ${all} lines you have looked at.` : ''}`}
      onDone={(d) => setDone((list) => [...list, d])} onNext={() => setAt(at + 1)} />
  );
}

function OneOfMany({ ctx, line, n, of, note, onDone, onNext }: {
  ctx: Ctx; line: MixedLine; n: number; of: number; note: string; onDone: (d: Done) => void; onNext: () => void;
}) {
  const { opening, tree, groups } = ctx;
  const plies = useMemo(() => expandLine(line.moves, opening.side), [line, opening.side]);
  const from = opening.reached.length;
  const asks = useMemo(() => asksOf(plies, from), [plies, from]);
  const finishRun = useCourse((s) => s.finishRun);
  const [saved, setSaved] = useState<CourseProgress | null>(null);
  const m = useMemory({
    ctx, plies, asks, from,
    onOver: (run) => {
      onDone({ lineId: line.lineId, plies, asks: asks.length, run });
      void finishRun(line.lineId, run.slips).then(setSaved);
    },
  });
  useEnter(m.over ? onNext : null);
  const group = groupOf(groups, line.lineId);
  return (
    <CourseFrame ctx={ctx} study={m.study} play={m.play} locked={LOCKED}
      moves={<StudyMoves study={m.study} back="Back to the line" />}
      controls={studyBar(m.study, m.over && <button type="button" className={PANEL_GOLD} onClick={onNext}>{n < of ? 'Next' : 'See how it went'} <ChevronRight size={15} aria-hidden /></button>)}>
      <div className={PANEL_PART} data-mixed>
        <RunHead ctx={ctx} asks={asks} run={m.run} note={`Line ${n} of ${of}`} />
        {!m.over ? <YourTurn m={m} /> : (
          <div className="cc-fade-in mt-2" data-done>
            <RunResult slips={m.run.slips} />
            <p className="mt-1 text-sm">{group && <b>{groupName(ctx, group)} </b>}<span className="text-muted">{movesText(repliesOf(tree, line.lineId))}</span></p>
            {saved && <p className="text-sm text-muted">{afterRun(saved, m.run.slips, Date.now())}</p>}
            <MoveIdea plies={plies} study={m.study} />
          </div>
        )}
        {note && !m.over && <p className="mt-3 text-[13px] text-muted">{note}</p>}
      </div>
      <StudyLines study={m.study} />
    </CourseFrame>
  );
}

function Summary({ ctx, done, onAgain }: { ctx: Ctx; done: Done[]; onAgain: () => void }) {
  const { opening, tree, openLine, setTab } = ctx;
  const all = done.reduce((s, d) => s + d.asks, 0);
  const slips = done.flatMap((d) => d.run.slipped.map((i) => ({ d, ply: d.plies[i] })));
  const study = useStudy({ startFen: START_FEN, line: opening.reached, at: opening.reached.length, bottom: opening.side, open: true, save: saveAs(opening) });
  useEnter(onAgain);
  return (
    <CourseFrame ctx={ctx} study={study} controls={<button type="button" className={PANEL_GOLD} onClick={onAgain}><RotateCcw size={14} aria-hidden /> Another run</button>}>
      <div className={PANEL_PART} data-summary>
        <KindSwitch ctx={ctx} />
        <p className="mt-2.5 text-[17px] font-bold">You knew {all - slips.length} of {all} moves</p>
        <p className="mt-0.5 text-sm text-muted">{done.length} {done.length === 1 ? 'line' : 'lines'}{slips.length === 0 && ', without a slip'}</p>
        {slips.length > 0 && (
          <>
            <p className="mb-1 mt-3 text-[13px] text-muted">Look at these again</p>
            <ul className="space-y-1">
              {slips.map(({ d, ply }) => (
                <li key={`${d.lineId} ${ply.ply}`}>
                  <button type="button" className="flex min-h-9 w-full items-center gap-2 rounded-lg border border-line/60 px-2.5 py-1 text-left hover:bg-raised"
                    onClick={() => { openLine(d.lineId, ply.ply - 1); setTab('learn'); }}>
                    <b className="text-[15px]">{moveText(ply.ply, ply.san)}</b>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{movesText(repliesOf(tree, d.lineId))}</span>
                    <ChevronRight size={15} className="shrink-0 text-muted" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <StudyLines study={study} />
    </CourseFrame>
  );
}
