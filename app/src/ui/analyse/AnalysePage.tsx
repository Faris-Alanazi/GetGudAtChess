import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Cpu, Download, Loader2, Pause, Play, PlugZap, RefreshCw, Square } from 'lucide-react';
import { useApp } from '../../store/useApp';
import { Button, Card, EmptyState, Page, ProgressBar, Stat } from '../kit';
import { formatDate, formatTimeControl } from '../games/GamesList';
import { analysedCount, chosenEngine, recheckCount, restPlanFor, timeLeft, useRun, waitingGames, workerCount } from './runStore';
import { formatDuration } from '../../engine/estimate';
import { ENGINE_BUILDS } from '../../engine/files';
import { STRENGTH_LABEL } from '../../engine/presets';
import { SERVER_DOWN_MESSAGE } from './serverHealth';
import { RunSettingsLine } from './RunSettingsLine';
import { ESTIMATE_FROM, estimateGames, restWords } from './runSettings';

const back = { to: '/games', label: 'My games' };

export default function AnalysePage() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const settings = useApp((s) => s.settings);
  const { status, progress, errors, workers, problem, start, pause, resume, stop, continueRun, background, recheckAll } = useRun();

  if (!games.length) {
    return (
      <Page title="Analyse my games" back={back}>
        <EmptyState
          icon={Cpu}
          title="No games yet"
          text="Bring in your chess.com games first."
          action={
            <Link to="/welcome">
              <Button variant="primary" icon={Download}>Bring in my games</Button>
            </Link>
          }
        />
      </Page>
    );
  }

  const done = analysedCount(games, analyses);
  const waitingList = waitingGames(games, analyses);
  const waiting = waitingList.length;
  // "Re-check all": games analysed with another engine or strength than the chosen ones
  const choice = chosenEngine();
  const recheck = recheckCount(games, analyses, choice);
  const rest = restPlanFor(settings);
  const recheckEst = recheck.length
    ? estimateGames({ games: recheck, analyses, choice, engines: workerCount(settings.analysisWorkers, choice.engine), rest })
    : null;
  const active = status === 'running' || status === 'paused';
  const byId = new Map(games.map((g) => [g.id, g]));

  return (
    <Page title="Analyse my games" back={back}>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="All games" value={games.length} />
        <Stat label="Analysed" value={done} tone="good" />
        <Stat label="Waiting" value={waiting} tone={waiting ? 'warn' : 'good'} />
      </div>

      <Card title="The run" icon={Play}>
        <div className="mb-3">
          <RunSettingsLine waiting={waitingList} analyses={analyses} active={active} />
        </div>
        <div className="flex flex-wrap gap-2">
          {!active && (
            <Button variant="primary" icon={Play} onClick={() => start()} disabled={!waiting}>
              {done > 0 && waiting ? `Analyse the ${waiting} waiting` : 'Start'}
            </Button>
          )}
          {!active && recheck.length > 0 && (
            <Button icon={RefreshCw} onClick={recheckAll}
              title={`Analyse again every game not yet checked with ${ENGINE_BUILDS[choice.engine].label} · ${STRENGTH_LABEL[choice.strength]}.${recheckEst ? ` ${ESTIMATE_FROM[recheckEst.from]}` : ''}`}>
              Re-check all {recheck.length}{recheckEst ? ` · ${formatDuration(recheckEst.ms / 1000)}` : ''}
            </Button>
          )}
          {active && background && waiting > (progress?.total ?? 0) - (progress?.done ?? 0) && (
            <Button variant="primary" icon={Play} onClick={() => start()}>
              Analyse all {waiting} waiting
            </Button>
          )}
          {status === 'running' && <Button icon={Pause} onClick={pause}>Pause</Button>}
          {status === 'paused' && !problem && <Button variant="primary" icon={Play} onClick={resume}>Resume</Button>}
          {active && <Button variant="danger" icon={Square} onClick={stop}>Stop</Button>}
        </div>

        {active && background && (
          <p className="mt-3 text-sm text-muted">
            The app found new games and is checking them in the background with {workers} engines.
          </p>
        )}

        {problem && (
          <div role="alert" className="mt-4 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm">
            <p className="flex items-start gap-2 font-medium text-bad">
              <PlugZap size={18} className="mt-0.5 shrink-0" aria-hidden />
              The run is paused.
            </p>
            <p className="mt-1">
              {problem === 'engine' ? 'An engine could not start or stopped answering. ' : ''}
              {SERVER_DOWN_MESSAGE}
            </p>
            <Button className="mt-3" variant="primary" icon={Play} onClick={() => void continueRun()}>Continue</Button>
          </div>
        )}

        {!active && !waiting && (
          <p className="mt-3 flex items-center gap-2 text-sm text-good">
            <CheckCircle2 size={18} aria-hidden /> All your games are analysed.
          </p>
        )}
        {status === 'stopped' && waiting > 0 && (
          <p className="mt-3 text-sm text-muted">Stopped. Finished games are saved. Start again to do the rest.</p>
        )}
        {status === 'finished' && waiting === 0 && (
          <p className="mt-3 text-sm">
            Done. <Link to="/progress" className="text-accent underline">See my progress</Link>
          </p>
        )}

        {active && progress && (
          <div className="mt-4 space-y-3">
            <ProgressBar
              value={progress.positionsDone}
              max={progress.positionsTotal}
              label={
                <>
                  <span>
                    {progress.done} of {progress.total} games done
                  </span>
                  <span>
                    {problem
                      ? 'Paused: needs you'
                      : status === 'paused'
                        ? 'Paused'
                        : progress.restingUntil
                          ? `Resting so the computer can cool down · carries on at ${new Date(progress.restingUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : timeLeft(progress.etaMs)}
                  </span>
                </>
              }
            />
            <p className="text-xs text-muted">
              Using {workers} engine{workers === 1 ? '' : 's'}. Each game is saved as soon as it is done, so you can leave this page.{' '}
              {rest ? `After every hour of work the engines rest for ${Math.round(rest.forMs / 60_000)} minutes.` : `No ${restWords(undefined) === 'no rest' ? 'rests' : 'rest'} this run.`}
              {status === 'paused' && ' Games already started will finish first.'}
            </p>
            {progress.running.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-sm font-medium">
                  Working on {progress.running.length} game{progress.running.length === 1 ? '' : 's'} at the same time.
                </h3>
                <ul className="space-y-1">
                  {progress.running.map((id) => {
                    const g = byId.get(id);
                    return (
                      <li key={id} className="flex items-center gap-2 rounded-lg bg-raised/60 px-3 py-2 text-sm">
                        <Loader2 size={15} className="animate-spin text-muted" aria-hidden />
                        {g ? (
                          <>
                            <span className="truncate">vs {g.opponentName}</span>
                            <span className="text-xs text-muted">
                              {formatTimeControl(g)} · {formatDate(g.playedAt)} · {Math.ceil(g.plyCount / 2)} moves
                            </span>
                          </>
                        ) : (
                          <span className="text-muted">A game</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
        {active && !progress && <p className="mt-3 text-sm text-muted">Starting the engines…</p>}

        {errors.length > 0 && (
          <div className="mt-4 rounded-xl border border-bad/30 bg-bad/10 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-bad">
              <AlertTriangle size={16} aria-hidden /> {errors.length} game{errors.length === 1 ? '' : 's'} could not be analysed
            </p>
            <p className="mt-1 text-xs text-muted">They stay waiting. Starting again tries them once more.</p>
            <ul className="mt-1 text-xs text-muted">
              {errors.slice(0, 5).map((e) => (
                <li key={e.gameId}>
                  vs {byId.get(e.gameId)?.opponentName ?? 'unknown'}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </Page>
  );
}
