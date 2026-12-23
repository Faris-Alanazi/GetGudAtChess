// An opening's page: one frame for its four tabs (Plan, Learn, Traps, Practice), so nothing moves when he changes from
// one to another. The study board's tools on the left (ui/study), the board, and the panel with the tabs at its top. Of
// today's 30 minutes it shows how much is done, and once the minutes of the openings are over the way on.
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Color } from '../../contracts/types';
import { lineState } from '../../course/trainer';
import { Board, type BoardProps } from '../board/Board';
import { RailButton } from '../board/BoardTools';
import { BoardFrame } from '../frame/BoardFrame';
import { PlayerBar } from '../frame/PlayerBar';
import { SidePanel } from '../frame/SidePanel';
import { materialOf } from '../frame/material';
import { reveal } from '../frame/reveal';
import { Badge, Segmented } from '../kit';
import { StudyEvalBar, StudyRail, type Study } from '../study';
import { DayLine, DayNext } from '../train/day';
import { leftWords } from '../train/day/words';
import { TAB_NAME, isOut, type Ctx } from './ctx';
import { CourseKey } from './parts';

/** The rail's Key button: what the colours on the board mean. */
function KeyButton() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <RailButton icon={<span className="text-base leading-none">ⓘ</span>} name="Key" on={open} title="What the colours mean" onClick={() => setOpen((o) => !o)} />
      {open && <CourseKey onClose={() => setOpen(false)} />}
    </div>
  );
}

export function CourseFrame({ ctx, study, locked, play, under, children, moves, controls, onLines }: {
  ctx: Ctx;
  study: Study;
  /** When the locked tools open ("Opens when the line is over"). */
  locked?: string;
  /** What the page changes on the study's board: whose move it is while he plays from memory, extra arrows, no last move. */
  play?: Partial<Pick<BoardProps, 'movable' | 'onMove' | 'shapes' | 'lastMove'>>;
  /** What stays in view under the tabs (the move on the board). */
  under?: ReactNode;
  children: ReactNode;
  moves?: ReactNode;
  controls?: ReactNode;
  /** Brings the list of all lines into view, on the tabs that have it: "5 of 31 learned" is the button. */
  onLines?: () => void;
}) {
  const { day, opening, progress, tabs, tab, setTab, practise } = ctx;
  const board = { ...study.board, ...play };
  // the end of a run stands at the top of the panel: it comes into view when he had gone down to the list
  useEffect(() => { if (study.open) reveal('*'); }, [study.open]);
  const material = materialOf(board.fen);
  const bar = (c: Color) => <PlayerBar color={c} name={c === 'white' ? 'White' : 'Black'} you={c === opening.side} material={material[c]} />;
  const now = Date.now();
  const learned = `${opening.lines.filter((l) => /learned|due/.test(lineState(progress[l.id], now))).length} of ${opening.lines.length} learned`;
  // a long name ("Against the Scandinavian") takes the room of the word; the tip still says it
  const count = opening.title.length > 20 ? learned.replace(' learned', '') : learned;
  return (
    <BoardFrame
      rail={<StudyRail study={study} locked={locked}><KeyButton /></StudyRail>}
      evalBar={<StudyEvalBar study={study} />}
      top={bar(study.bottom === 'white' ? 'black' : 'white')}
      bottom={bar(study.bottom)}
      onWheelStep={study.wheel}
      board={<Board {...board} />}
      side={(
        // he steps through the moves and the words change with each: as tall as the board, so the buttons stand still
        <SidePanel
          tall={study.open}
          back={day ? { to: '/', label: 'Train' } : { to: '/train/openings', label: 'All openings' }}
          title={opening.title}
          badge={day && <Badge className="shrink-0 whitespace-nowrap">{leftWords(day.left)}</Badge>}
          right={onLines
            ? <button type="button" onClick={onLines} title={`${learned}: all lines`} data-learned className="flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-xs text-muted tabular-nums hover:bg-raised hover:text-ink">{count} <ChevronDown size={13} aria-hidden /></button>
            : <span className="px-1.5 text-xs text-muted tabular-nums" title={learned} data-learned>{count}</span>}
          head={(
            <>
              <DayLine className="mt-1.5" />
              <Segmented wide label="Plan, learn, traps or practice" value={tab} onChange={(t) => (t === 'practice' ? practise() : setTab(t))}
                options={tabs.map((t) => ({ value: t, label: TAB_NAME[t] }))} className="mt-2" />
            </>
          )}
          under={under}
          moves={moves}
          // the time is over: a line he is playing comes to its end first
          controls={isOut(ctx) && study.open ? <>{controls}<DayNext part="openings" finished panel /></> : controls}
        >
          {children}
        </SidePanel>
      )}
    />
  );
}
