import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Cpu, Download, ListChecks, Loader2, Plus } from 'lucide-react';
import type { GameRecord, Speed } from '../../contracts/types';
import { LOSS_TAG, lossTag, openingOf, whyLost, type LossReason } from '../../eval';
import { useBook } from '../../store/book';
import { useApp } from '../../store/useApp';
import { analysedCount, useRun, waitingGames } from '../analyse/runStore';
import { Badge, Button, EmptyState, Segmented } from '../kit';
import { matches, readFilters, withFilter, type GameFilters } from './filters';
import { ORIGIN_FILTERS, gameLabel, originOf } from './origin';
import { PausedGames } from './PausedGames';

export const SPEED_WORD: Record<Speed, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Daily' };

/** The time control in short: "5+3", "10 min", "Daily"; a game played here with no clock: "No clock"; added by hand with no clock known: its speed. */
export function formatTimeControl(g: Pick<GameRecord, 'baseSeconds' | 'incrementSeconds' | 'speed' | 'timeControl'> & { source?: GameRecord['source'] }): string {
  if (g.speed === 'daily') return 'Daily';
  if (!g.baseSeconds && g.source === 'app') return 'No clock';
  if (!g.baseSeconds && g.source === 'manual') return SPEED_WORD[g.speed];
  if (!g.baseSeconds) return g.timeControl;
  const base = g.baseSeconds >= 60 ? `${+(g.baseSeconds / 60).toFixed(1)}` : `${g.baseSeconds}s`;
  return g.incrementSeconds ? `${base}+${g.incrementSeconds}` : `${base} min`;
}

export function formatDate(t: number): string {
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

/** The colour he had, as a small dot. */
export function SideDot({ color }: { color: GameRecord['playerColor'] }) {
  return (
    <span
      className={`h-3 w-3 shrink-0 rounded-full border border-[#5f6368] ${color === 'white' ? 'bg-[#F5EBDD]' : 'bg-[#111315]'}`}
      title={color === 'white' ? 'You had White' : 'You had Black'}
    />
  );
}

const RESULT_TONE = { win: 'good', loss: 'bad', draw: 'neutral' } as const;
const RESULT_WORD = { win: 'Won', loss: 'Lost', draw: 'Draw' } as const;
const PAGE = 60;
const SPEEDS: Speed[] = ['blitz', 'rapid', 'bullet', 'daily'];

/** The Games tab of My games: the paused games, the filters (only those that tell his games apart) and the list. */
export function GamesTab() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const [shown, setShown] = useState(PAGE);
  const set = <K extends keyof GameFilters>(name: K) => (v: GameFilters[K]) => {
    setParams((q) => withFilter(q, name, v), { replace: true });
    setShown(PAGE);
  };
  // openings by the book's names, as the review and Progress name them
  const book = useBook();
  // the games the engine is checking now (a background review): "Checking…" instead of "Not analysed"
  const checking = useRun((s) => (s.status === 'running' ? s.progress?.running : undefined));

  /** Why each lost game was lost: the same reason as on Progress and in the game's report. */
  const reasons = useMemo(() => {
    const m = new Map<string, LossReason>();
    for (const g of games) {
      const why = g.result === 'loss' && analyses[g.id] ? whyLost(g, analyses[g.id]) : null;
      if (why) m.set(g.id, why);
    }
    return m;
  }, [games, analyses]);
  // what his games can be told apart by: no filter that filters nothing
  const { speeds, origins } = useMemo(() => {
    const has = { speeds: new Set(games.map((g) => g.speed)), origins: new Set(games.map(originOf)) };
    return {
      speeds: SPEEDS.filter((s) => has.speeds.has(s) || filters.speed === s),
      origins: ORIGIN_FILTERS.filter((o) => o.value === 'all' || has.origins.has(o.value) || filters.from === o.value),
    };
  }, [games, filters]);
  const list = useMemo(
    () => games.filter((g) => matches(g, filters, reasons.get(g.id)?.how)),
    [games, filters, reasons],
  );

  if (!games.length) {
    return (
      <>
        <PausedGames />
        <EmptyState
          icon={ListChecks}
          title="No games yet"
          text="Bring in your chess.com games, or add a game you played somewhere else."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/welcome">
                <Button variant="primary" icon={Download}>Bring in my games</Button>
              </Link>
              <Link to="/games/add">
                <Button icon={Plus}>Add a game</Button>
              </Link>
            </div>
          }
        />
      </>
    );
  }

  const analysed = analysedCount(games, analyses);
  const waiting = waitingGames(games, analyses).length;

  return (
    <>
      <PausedGames />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted tabular">
          {list.length < games.length && `${list.length} of `}{games.length} game{games.length === 1 ? '' : 's'}{analysed < games.length && ` · ${analysed} analysed`}
        </p>
        {waiting > 0 && (
          <Link to="/analyse">
            <Button size="sm" icon={Cpu}>Analyse {waiting} game{waiting === 1 ? '' : 's'}</Button>
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap" data-filters>
        {speeds.length > 1 && (
          <Segmented<GameFilters['speed']>
            label="Speed"
            value={filters.speed}
            onChange={set('speed')}
            options={[{ value: 'all', label: 'All speeds' }, ...speeds.map((s) => ({ value: s, label: SPEED_WORD[s] }))]}
          />
        )}
        <Segmented<GameFilters['result']>
          label="Result"
          value={filters.result}
          onChange={set('result')}
          options={[
            { value: 'all', label: 'All results' },
            { value: 'win', label: 'Wins' },
            { value: 'loss', label: 'Losses' },
            { value: 'draw', label: 'Draws' },
          ]}
        />
        {filters.result === 'loss' && (
          <Segmented<GameFilters['why']>
            label="Why it was lost"
            value={filters.why}
            onChange={set('why')}
            options={[{ value: 'all', label: 'Any reason' }, ...(['slip', 'blow', 'slide', 'time'] as const).map((how) => ({ value: how, label: LOSS_TAG[how] }))]}
          />
        )}
        {origins.length > 2 && (
          <Segmented<GameFilters['from']> label="Where from" value={filters.from} onChange={set('from')} options={origins} />
        )}
      </div>

      {list.length === 0 ? (
        <EmptyState title="No games match" text="Try a different filter." />
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-line/70 bg-surface">
          <ul className="divide-y divide-line/60">
            {list.slice(0, shown).map((g) => {
              const a = analyses[g.id];
              const opening = openingOf(g, a, book);
              const why = reasons.get(g.id);
              return (
                <li key={g.id}>
                  <Link to={`/games/${encodeURIComponent(g.id)}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-raised/60">
                    <SideDot color={g.playerColor} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{g.opponentName}</span>
                        {g.opponentRating !== undefined && <span className="text-sm text-muted tabular">{g.opponentRating}</span>}
                        {/* chess.com goes without saying: only the others are named */}
                        {originOf(g) !== 'chesscom' && <Badge className="shrink-0">{gameLabel(g)}</Badge>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <span>{formatTimeControl(g)}</span>
                        <span aria-hidden>·</span>
                        <span>{formatDate(g.playedAt)}</span>
                        {why && (
                          <>
                            <span aria-hidden className="md:hidden">·</span>
                            <span className="md:hidden">{lossTag(why)}</span>
                          </>
                        )}
                        {opening && (
                          <>
                            <span aria-hidden className="hidden sm:inline">·</span>
                            <span className="hidden truncate sm:inline">{opening}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {why && <span className="mr-2 hidden text-xs text-muted md:block" title="Why this game was lost">{lossTag(why)}</span>}
                      {a ? (
                        <span className="hidden text-right sm:block" title="Your accuracy in this game">
                          <span className="block text-sm font-semibold tabular">{Math.round(a.summary.accuracy)}%</span>
                          <span className="block text-[11px] text-muted">accuracy</span>
                        </span>
                      ) : checking?.includes(g.id) ? (
                        <Badge tone="info" className="hidden sm:inline-flex"><Loader2 size={12} className="animate-spin" aria-hidden /> Checking…</Badge>
                      ) : (
                        <Badge className="hidden sm:inline-flex">Not analysed</Badge>
                      )}
                      {a && <span className="text-xs text-muted sm:hidden"><b className="text-sm text-ink tabular">{Math.round(a.summary.accuracy)}%</b></span>}
                      <Badge tone={RESULT_TONE[g.result]} className="w-14 justify-center">{RESULT_WORD[g.result]}</Badge>
                      <ChevronRight size={18} className="text-muted" aria-hidden />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
          {list.length > shown && (
            <div className="border-t border-line/60 p-3 text-center">
              <Button variant="ghost" onClick={() => setShown(shown + PAGE)}>
                Show more ({list.length - shown} left)
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
