// The coach beside a game that is being played: the talk with him, the question at a stop, the reason step by step (the same
// parts as in a lesson, ui/lesson), and what the stops of a game add up to. It needs no key: the words come from
// coach/brain, the facts from the engine. What is said and what it does comes from useGameTalk.ts.
import { Link } from 'react-router-dom';
import { Dumbbell, Eye, GraduationCap, Lightbulb, Loader2, RotateCcw } from 'lucide-react';
import type { SpotId } from '../../contracts/types';
import { justSaid, questionOf } from '../../coach/brain/lesson';
import type { GameCoach, Stop } from '../../coach/lesson/useGameCoach';
import { SPOTS } from '../../eval/spots';
import { FRAMEWORK } from '../../framework/lines';
import { PANEL_PART, PANEL_SMALL } from '../frame/SidePanel';
import { DOT, useFrameworkShown } from '../framework/Framework';
import { ShieldTag } from '../framework/ShieldTag';
import { Button, cx } from '../kit';
import { Newest, Talk } from '../../coach/talk/Talk';
import { TalkBox } from '../../coach/talk/TalkBox';
import { NotThat, Question, WhySteps } from '../lesson/parts';
import { puzzlesLink } from '../puzzles/address';
import type { GameTalk } from './useGameTalk';
import { foundAfter, summarise, times, type StopRecord } from './safetyNet';

/** The game goes on: what was said since his last move, and whose turn it is. `stopped`: a stop from before that has no question of its own. */
export function CoachStatus({ myTurn, checking, stopped, game, botError }: { myTurn: boolean; checking: boolean; stopped: boolean; game: GameTalk; botError: string | null }) {
  const { lines, waiting } = game;
  return (
    <div className={cx(PANEL_PART, 'space-y-2')} data-status>
      {(lines.length > 0 || waiting) && <Talk lines={lines} waiting={waiting} />}
      {!stopped && (
        <p className="text-sm">
          {checking
            ? <span className="inline-flex items-center gap-2 text-muted"><Loader2 size={14} className="animate-spin" aria-hidden /> The coach looks at your move…</span>
            : myTurn ? <b>Your move.</b> : <span className="text-muted">The bot is thinking…</span>}
        </p>
      )}
      {botError && <p className="text-sm text-bad">The bot had a problem: {botError}</p>}
      {lines.length > 1 && <Newest on={`${lines.at(-1)!.key}|${!!waiting}`} />}
    </div>
  );
}

/** The game is stopped: the talk, once the answer is out the reason, and what was said after it. */
export function CoachStop({ coach, stop, game }: { coach: GameCoach; stop: Stop; game: GameTalk }) {
  const [listShown] = useFrameworkShown();
  const { lesson: l } = coach;
  const { moment: m, steps } = stop;
  const { lines, since, waiting } = game;
  const free = !l.busy && !l.demo;
  return (
    <div className={cx(PANEL_PART, 'space-y-3')} data-coach-stop={l.stage} data-ask={m.ask ?? 'none'}>
      <Talk lines={lines} waiting={!steps.length && waiting} />
      {l.stage === 'find' && (
        <div className="flex flex-wrap gap-1.5">
          {l.demo && <button key="again" type="button" className={PANEL_SMALL} onClick={() => coach.act({ type: 'again' })}><RotateCcw size={14} aria-hidden /> Try again</button>}
          {m.ask !== 'move' && <button key="hint" type="button" className={PANEL_SMALL} disabled={!free || l.runs[0].hint} onClick={() => coach.act({ type: 'hint' })} title="Lights the piece to look at (H)"><Lightbulb size={14} aria-hidden /> Hint</button>}
          <button key="show" type="button" className={PANEL_SMALL} disabled={!free} onClick={coach.showMe} title="The coach shows it (A)"><Eye size={14} aria-hidden /> Show me</button>
        </div>
      )}
      {steps.length > 0 && (
        <>
          <WhySteps steps={steps} on={game.view === stop.view ? stop.at : null} onPick={game.showStep} />
          {l.habit && <Talk lines={[{ key: 'habit', who: 'coach', text: l.habit }]} />}
          {/* with the list "Before every move" on the screen the question is lit there */}
          {!listShown && <Question q={questionOf(m)} lead="The question that catches it" />}
          {(since.length > 0 || waiting) && <Talk lines={since} waiting={waiting} />}
        </>
      )}
      {justSaid(l) && !waiting && <NotThat onPress={() => coach.act({ type: 'notThat' })} />}
      <Newest on={`${lines.at(-1)?.key}|${since.at(-1)?.key}|${!!waiting}|${steps.length}`} />
    </div>
  );
}

/** Under the buttons, the whole game long: he says a move, asks something, or says what a button does. */
export function CoachBox({ game, stopped, onEmpty }: { game: GameTalk; stopped: boolean; onEmpty?: () => void }) {
  const { talk } = game;
  return (
    <div className="shrink-0 space-y-2.5 border-t border-line px-3 py-2.5" data-play-foot>
      {talk.problem && <p className="text-sm text-muted" role="status">{talk.problem}</p>}
      <TalkBox onSend={talk.say} placeholder={stopped ? 'Say the move, or ask me something…' : 'Ask me anything…'} mic={talk.mic} onEmpty={onEmpty} />
    </div>
  );
}

/** The kind of mistake that stopped him most, to practise: only one with a name of its own. */
function mostOften(stops: StopRecord[]): SpotId | null {
  const n = new Map<SpotId, number>();
  for (const s of stops) if (s.spot && SPOTS[s.spot].named) n.set(s.spot, (n.get(s.spot) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** After the game: the stops under the questions of the list, never under a Safe? row of their own (the shield tag says it). */
export function CoachSummary({ stops }: { stops: StopRecord[] }) {
  const s = summarise(stops);
  const spot = mostOften(stops);
  return (
    <div className={cx(PANEL_PART, 'cc-fade-in')} data-net-summary>
      <p className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
        <GraduationCap size={16} className="text-muted" aria-hidden /> Your game with the coach
      </p>
      {s.stops === 0 ? (
        <p className="text-sm">The coach never had to stop you. Every move held.</p>
      ) : (
        <>
          <p className="text-sm">The coach stopped you <b>{times(s.stops)}</b>. {foundAfter(s)}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {s.byLine.map((r) => {
              const line = r.line ? FRAMEWORK.find((l) => l.id === r.line) : undefined;
              return (
                <li key={r.line ?? 'none'} className="flex items-center justify-between gap-3 rounded-lg bg-raised/70 px-2.5 py-1.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    {line && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: DOT[line.tone] }} aria-hidden />}
                    <span>{line ? line.name : 'A big mistake with no simple question'}</span>
                    {line && r.unsafe > 0 && <ShieldTag tone={line.tone} count={r.unsafe} />}
                  </span>
                  <b className="tabular">{r.count}</b>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Link to={spot ? puzzlesLink({ aims: [spot] }) : puzzlesLink({ mode: 'look', start: true })} className="mt-3 block">
        <Button className="w-full" icon={Dumbbell}>{spot ? `Practise: ${SPOTS[spot].name.toLowerCase()}` : 'Practise board vision'}</Button>
      </Link>
    </div>
  );
}
