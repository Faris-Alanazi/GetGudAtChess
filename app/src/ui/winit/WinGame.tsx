// One game on "Win it", in the frame every board page has: he plays on, the engine judges each of his moves, and when the
// win is gone the game stops calmly, shows the move, and lets him take it back or look at it. The study board's tools stay
// locked until the game is over (or until he chooses to look), so nothing gives the right move away. As a part of today's
// 30 minutes the way on is the next part (DayNext).
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, Eye, Loader2, RotateCcw, Undo2, X } from 'lucide-react';
import type { Color, GameRecord } from '../../contracts/types';
import type { WinResult, WinTask } from '../../trainer/winit';
import { Board } from '../board/Board';
import { playSound } from '../board/sounds';
import { BoardFrame } from '../frame/BoardFrame';
import { PlayerBar } from '../frame/PlayerBar';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART, PANEL_SMALL, SidePanel } from '../frame/SidePanel';
import { materialOf, type SideMaterial } from '../frame/material';
import { FrameworkSide, FrameworkUnder } from '../framework/Framework';
import { cx } from '../kit';
import { useEnter } from '../kit/keys';
import { StudyEvalBar, StudyLines, StudyMoves, StudyRail, studyBar, useStudy } from '../study';
import { DayLine, DayNext, isDayLink } from '../train/day';
import { useWinGame } from './useWinGame';
import { backWords, howTo, stopWords, taskWords } from './words';

/** A basic mate starts from a made-up position: nothing was taken there. */
const NO_MATERIAL: SideMaterial = { taken: [], plus: 0 };

export function WinGame({ task: given, game, best: bestNow, save, next, onAgain }: {
  task: WinTask;
  /** The game it is from. */
  game?: GameRecord;
  /** The fewest moves he has needed for this mate. */
  best: number | null;
  save: (r: WinResult) => Promise<void>;
  /** The gold button once the game is over. */
  next: { label: string; onClick: () => void };
  onAgain: () => void;
}) {
  // as they were when he began: the list behind this page goes on changing
  const [task] = useState(given);
  const [best] = useState(bestNow);
  const g = useWinGame(task, save);
  const { play } = g;
  const { stop } = play;
  const [looking, setLooking] = useState(false);
  const open = !!stop && (stop.won || looking);
  const slip = stop?.turn;
  const study = useStudy({
    startFen: task.fen, line: play.steps.map((s) => s.uci),
    // a stopped game stands where the move was made; once he looks, that move is on the board and Why? explains it
    at: slip === undefined ? play.steps.length : 2 * slip + (open ? 1 : 0),
    bottom: task.color, open,
    save: { label: taskWords(task, game).title, source: 'practice', ...(task.gameId ? { gameId: task.gameId, ply: Math.max(0, task.ply! - 1) } : {}) },
  });
  const wrong = slip === undefined ? undefined : play.steps[2 * slip].uci;
  const board = open ? study.board : {
    ...study.board,
    movable: g.hisTurn ? task.color : 'none' as const,
    onMove: (from: string, to: string, promotion?: string) => { if (!g.move(from + to + (promotion ?? ''))) playSound('error'); },
    shapes: wrong ? [{ orig: wrong.slice(0, 2), dest: wrong.slice(2, 4), brush: 'red' as const }] : [],
  };

  // the bar holds what he can do now: nothing while the game is open; "That's enough" once the engine calls it decided;
  // after a slip taking the move back, or looking at it; at the end the way on
  const stopped = slip !== undefined && !looking;
  const ofDay = isDayLink(useLocation().search);
  const gold = !stop
    ? task.kind === 'game' && g.canEnd ? { label: "That's enough", icon: Check, press: g.end } : null
    : stopped ? { label: 'Take it back', icon: Undo2, press: g.takeBack }
      : { label: next.label, icon: ArrowRight, press: next.onClick };
  // he went through a game of his to its end: that is this part of the day (a basic mate is practice beside it)
  const over = !!stop && !stopped && task.kind !== 'mate';
  useEnter(gold && !(over && ofDay) ? gold.press : null);
  const goldButton = gold && <button type="button" className={PANEL_GOLD} onClick={gold.press} data-gold title="Enter or the space bar"><gold.icon size={16} aria-hidden /> {gold.label}</button>;
  const own = gold && (
    <>
      {stopped && <button type="button" className={PANEL_BAR} onClick={() => setLooking(true)} title="Opens the engine, the arrows and Why?"><Eye size={15} aria-hidden /> Look at it</button>}
      {over ? <DayNext part="win" finished panel or={goldButton} /> : goldButton}
    </>
  );

  const words = stop ? stopWords(task, play, best) : { tone: 'ask' as const, ...asked(task, game) };
  const VerdictIcon = words.tone === 'good' ? Check : words.tone === 'bad' ? X : null;
  const material = materialOf(board.fen);
  const them = task.kind === 'game' ? 'Bot' : 'Engine';
  const bar = (c: Color) => <PlayerBar color={c} name={c === task.color ? 'You' : them} material={task.kind === 'mate' ? NO_MATERIAL : material[c]} />;
  return (
    <BoardFrame
      rail={<StudyRail study={study} locked="Opens when the game is over" />}
      evalBar={<StudyEvalBar study={study} />}
      top={bar(study.bottom === 'white' ? 'black' : 'white')}
      bottom={bar(study.bottom)}
      onWheelStep={study.wheel}
      board={<Board {...board} />}
      side={(
        <SidePanel
          back={ofDay ? { to: '/', label: 'Train' } : { to: '/train/win', label: 'all games' }}
          title="Win it"
          head={<DayLine className="mt-1.5" />}
          right={(
            <button type="button" className={PANEL_SMALL} onClick={onAgain} title={task.kind === 'mate' ? 'A new position' : 'From the start again'}>
              <RotateCcw size={14} aria-hidden /> Start again
            </button>
          )}
          under={(
            <div aria-live="polite" data-headline={words.tone}>
              <p className={cx('flex min-h-6 items-center gap-2 text-base font-semibold', words.tone === 'good' && 'text-good', words.tone === 'bad' && 'text-bad')}>
                {VerdictIcon && <VerdictIcon size={18} className="shrink-0" aria-hidden />} {words.title}
              </p>
              <p className="mt-0.5 text-sm text-muted">{words.text}</p>
              {stop && !task.mate && (
                <p className="mt-1 text-sm text-muted" data-over>
                  {backWords({ won: stop.won, takebacks: play.takebacks })}
                  {open && task.gameId && <> <Link to={`/games/${task.gameId}?ply=${Math.max(0, task.ply! - 1)}`} target="_blank" title="Opens beside this one" className="whitespace-nowrap text-accent hover:underline">See the game</Link></>}
                </p>
              )}
            </div>
          )}
          moves={<StudyMoves study={study} back="Back to the game" />}
          note={g.error && (
            <span className="flex items-center justify-between gap-2">
              <span className="text-bad">The engine had a problem: {g.error}</span>
              <button type="button" className={PANEL_SMALL} onClick={g.retry}>Try again</button>
            </span>
          )}
          controls={studyBar(study, own)}
        >
          <div data-status={g.busy ?? (stop ? 'over' : 'his')}>
            {!stop && (
              <div className={PANEL_PART}>
                <p className="flex min-h-5 items-center gap-2 text-sm">
                  {g.busy ? <><Loader2 size={14} className="animate-spin text-muted" aria-hidden /><span className="text-muted">{g.busy === 'bot' ? `The ${them.toLowerCase()} is thinking…` : 'The engine takes a longer look…'}</span></>
                    : <b>Your move.</b>}
                </p>
                {g.canEnd && <p className="cc-fade-in mt-1.5 text-sm" data-decided>The engine calls this decided. You can stop here, or play on to checkmate.</p>}
              </div>
            )}
            {!stop && task.mate && (
              <div className={PANEL_PART} data-how>
                <h2 className="text-sm font-semibold">How it is done</h2>
                <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-sm text-muted">{howTo(task.mate).map((s) => <li key={s}>{s}</li>)}</ol>
              </div>
            )}
            <StudyLines study={study} />
            {!stop && !task.mate && (
              <div className="px-3 py-2">
                <FrameworkSide lit={null} />
                <FrameworkUnder lit={null} />
              </div>
            )}
          </div>
        </SidePanel>
      )}
    />
  );
}

/** The question at the top while he plays. */
function asked(task: WinTask, game?: GameRecord): { title: string; text: string } {
  const { title, from } = taskWords(task, game);
  return { title, text: from };
}
