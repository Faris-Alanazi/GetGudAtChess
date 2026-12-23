// Traps: the one to three traps that really happen in the opening, played through on the board. "For you": he watches it
// once, then plays his side from memory. "Watch out": the moves run up to a natural mistake of his own, and he finds
// what the other side plays now; then what went wrong, and what the course plays instead (course/trap.ts).
import { useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronRight, Play, RotateCcw } from 'lucide-react';
import { useCourse } from '../../course/store';
import { START_FEN, expandLine } from '../../course/trainer';
import { insteadOf, mistakeFen, mistakeOf100, trapAsks, trapFrom, trapId, trapSans } from '../../course/trap';
import type { CourseTrap } from '../../course/types';
import { WORLD_SOURCE } from '../../contracts/explorer';
import { useKnownWorld } from '../../explorer/useWorld';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART } from '../frame/SidePanel';
import { Badge, cx } from '../kit';
import { useEnter } from '../kit/keys';
import { StudyLines, StudyMoves, studyBar, useStudy } from '../study';
import { saveAs, type Ctx } from './ctx';
import { CourseFrame } from './frame';
import { MoveIdea, YourTurn, useMemory } from './memory';
import { moveText, shapesOf } from './parts';
import { mistakeWords } from './words';

/** The moves before the question play a little slower than a reply does: he should follow them. */
const RUN_UP_MS = 800;

export function Traps({ ctx }: { ctx: Ctx }) {
  const { opening, progress } = ctx;
  const traps = opening.traps!;
  const solved = (t: CourseTrap) => (progress[trapId(t)]?.cleanRuns ?? 0) > 0;
  /** A trap of his is shown once before he plays it. */
  const first = (t: CourseTrap): boolean => t.whose === 'yours' && progress[trapId(t)] === undefined;
  const [now, setNow] = useState(() => {
    const t = traps.find((x) => !solved(x)) ?? traps[0];
    return { id: t.id, round: 0, watch: first(t) };
  });
  const trap = traps.find((t) => t.id === now.id)!;
  const open = (t: CourseTrap, watch = first(t)) => setNow({ id: t.id, round: now.round + 1, watch });
  const next = traps.find((t) => t !== trap && !solved(t));
  const list = (
    <ul className="space-y-1 border-b border-line px-2 py-2" data-traps>
      {traps.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => open(t)} aria-current={t === trap || undefined} data-trap={t.id}
            className={cx('flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1 text-left', t === trap ? 'bg-accent/15 ring-1 ring-accent/50' : 'hover:bg-raised')}>
            <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{t.title}</span>
            {solved(t) && <Check size={15} className="shrink-0 text-good" aria-label="Solved" />}
            <Badge tone={t.whose === 'yours' ? 'good' : 'warn'} className="shrink-0">{t.whose === 'yours' ? 'For you' : 'Watch out'}</Badge>
          </button>
        </li>
      ))}
    </ul>
  );
  const key = `${trap.id} ${now.round}`;
  return now.watch
    ? <WatchTrap key={key} ctx={ctx} trap={trap} list={list} onPlay={() => open(trap, false)} />
    : <PlayTrap key={key} ctx={ctx} trap={trap} list={list} onAgain={() => open(trap, false)} onWatch={() => open(trap, true)} onNext={next && (() => open(next))} />;
}

interface Props { ctx: Ctx; trap: CourseTrap; list: ReactNode }

/** What goes wrong, and how many people it happens to (when the worldwide numbers of the position are there). */
function TrapText({ trap }: { trap: CourseTrap }) {
  const n = mistakeOf100(trap, useKnownWorld(useMemo(() => mistakeFen(trap), [trap])));
  return (
    <div className="mt-1.5" data-text>
      <p className="text-[15px] leading-snug">{trap.text}</p>
      {n !== null && <p className="mt-1 text-[13px] text-muted" title={`Worldwide: ${WORLD_SOURCE}`} data-how-many>{mistakeWords(n)}</p>}
    </div>
  );
}

/** His trap, move by move with its ideas. */
function WatchTrap({ ctx, trap, list, onPlay }: Props & { onPlay: () => void }) {
  const { opening } = ctx;
  const plies = useMemo(() => expandLine(trap.moves, opening.side), [trap, opening.side]);
  const study = useStudy({
    startFen: START_FEN, line: trapSans(trap), at: trapFrom(trap, opening), bottom: opening.side, open: true, save: saveAs(opening),
    marks: (k) => (k > 0 ? shapesOf(plies[k - 1].draw) : []),
  });
  const p = plies[study.at - 1];
  const end = study.at >= plies.length;
  const go = end ? onPlay : () => study.go(study.at + 1);
  useEnter(go);
  return (
    <CourseFrame ctx={ctx} study={study} moves={<StudyMoves study={study} back="Back to the trap" />}
      controls={studyBar(study, <button type="button" className={PANEL_GOLD} onClick={go}>{end ? <><Play size={14} aria-hidden /> Now play it yourself</> : <>Next move <ChevronRight size={15} aria-hidden /></>}</button>)}>
      {list}
      <div className={PANEL_PART} data-watch>
        <p className="text-[13px] text-muted">See it once, then play it yourself.</p>
        {p && !study.astray && (
          <div className="mt-2">
            <div className="flex items-center gap-2">
              <span className="text-[17px] font-bold">{moveText(p.ply, p.san)}</span>
              <Badge tone={p.ply === trap.mistake ? 'warn' : 'neutral'}>{p.ply === trap.mistake ? 'Their mistake' : p.mine ? 'Your move' : 'Their move'}</Badge>
            </div>
            <p key={p.ply} className="cc-fade-in mt-1.5 text-[16px] font-semibold leading-snug">{p.idea}</p>
          </div>
        )}
        {end && <TrapText trap={trap} />}
      </div>
      <StudyLines study={study} />
    </CourseFrame>
  );
}

function PlayTrap({ ctx, trap, list, onAgain, onWatch, onNext }: Props & { onAgain: () => void; onWatch: () => void; onNext?: () => void }) {
  const { opening } = ctx;
  const yours = trap.whose === 'yours';
  const plies = useMemo(() => expandLine(trap.moves, opening.side), [trap, opening.side]);
  const from = trapFrom(trap, opening);
  const asks = useMemo(() => trapAsks(trap, plies, from), [trap, plies, from]);
  const finishRun = useCourse((s) => s.finishRun);
  const m = useMemory({ ctx, plies, asks, from, wait: yours ? undefined : RUN_UP_MS, onOver: (run) => { void finishRun(trapId(trap), run.slips); } });
  const instead = useMemo(() => insteadOf(trap, opening), [trap, opening]);
  const mistake = plies[trap.mistake - 1];
  const answer = plies[trap.mistake];
  const { shown } = m.run;
  const them = opening.side === 'white' ? 'Black' : 'White';
  const gold = m.run.slips === 0 && onNext ? onNext : onAgain;
  useEnter(m.over ? gold : null);
  return (
    <CourseFrame ctx={ctx} study={m.study} play={m.play} locked="Opens when the trap is over"
      moves={<StudyMoves study={m.study} back="Back to the trap" />}
      controls={studyBar(m.study, m.over ? (
        <>
          {onNext && <button type="button" className={gold === onNext ? cx(PANEL_GOLD, 'order-last') : PANEL_BAR} onClick={onNext}>Next trap <ChevronRight size={15} aria-hidden /></button>}
          <button type="button" className={gold === onAgain ? PANEL_GOLD : PANEL_BAR} onClick={onAgain}><RotateCcw size={14} aria-hidden /> Again</button>
        </>
      ) : yours && <button type="button" className={PANEL_BAR} onClick={onWatch}>Show it to me first</button>)}>
      {list}
      <div className={PANEL_PART} data-play-trap>
        {!m.over ? (
          <>
            {yours ? <YourTurn m={m} /> : shown < trap.mistake ? <p className="text-[17px] font-bold opacity-40">Watch the moves</p> : shown === trap.mistake ? (
              <>
                <p className="text-[15px]">You just played <b>{moveText(mistake.ply, mistake.san)}</b>.</p>
                <YourTurn m={m} words={`What does ${them} play now?`} />
              </>
            ) : (
              <>
                <p className="text-[15px] leading-snug"><b>{moveText(answer.ply, answer.san)}</b> {answer.idea}</p>
                <p className="mt-1.5 text-[17px] font-bold opacity-40">Watch what follows</p>
              </>
            )}
          </>
        ) : (
          <div className="cc-fade-in" data-done>
            <p className={cx('flex items-center gap-2 text-[17px] font-bold', m.run.slips === 0 && 'text-good')}>
              {m.run.slips === 0 ? <><Check size={18} aria-hidden /> {yours ? 'You know this trap' : 'You found it'}</> : `Done, with ${m.run.slips} ${m.run.slips === 1 ? 'slip' : 'slips'}`}
            </p>
            <TrapText trap={trap} />
            {instead && (
              <p className="mt-2 rounded-lg border border-info/40 bg-info/10 p-2.5 text-[15px] leading-snug" data-instead>
                Play <b className="text-info">{moveText(instead.ply, instead.san)}</b> instead. {instead.idea}
              </p>
            )}
            <MoveIdea plies={plies} study={m.study} />
          </div>
        )}
      </div>
      <StudyLines study={m.study} />
    </CourseFrame>
  );
}
