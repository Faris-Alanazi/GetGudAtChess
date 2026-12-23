// "Worldwide": what players on Lichess played from this position, most played first, with how those games ended
// (white wins, draws, black wins). Where there is little to say (hardly anybody reached the position, no key, no connection) it is one
// quiet line, and where nobody has been there is nothing at all. While the next position is looked up it keeps its shape, so
// the page does not jump at every step. It brings its own part of the panel, with the line under it.
// The numbers: src/explorer/useWorld.ts. Those of the course's positions come with the app and show without asking.
import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WORLD_SOURCE, WORLD_TOP, type WorldAnswer, type WorldMove } from '../../contracts/explorer';
import { shipAllWorlds } from '../../course/worldFile';
import { useWorld } from '../../explorer/useWorld';
import { PANEL_PART } from '../frame/SidePanel';
import { cx } from '../kit';

export const compactCount = (n: number): string =>
  n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n);
const share = (part: number, all: number) => (all > 0 ? Math.round((part / all) * 100) : 0);

/** Fewer games than this say little about a move: no list, one quiet line. */
export const FEW_GAMES = 50;

/** The quiet line for an answer that has little to show ('': nothing at all, nobody has been here. null: there is a list). */
export function worldLine(a: WorldAnswer): string | null {
  if (a.status === 'no-key') return 'needs your free Lichess key.';
  if (a.status === 'refused') return 'Lichess did not accept your key.';
  if (a.status === 'busy') return 'Lichess asked for a short pause.';
  if (a.status === 'offline') return 'Lichess could not be reached.';
  if (a.games === 0) return '';
  if (a.games >= FEW_GAMES) return null;
  const played = a.moves.slice(0, 3).map((m) => `${m.san} ${m.games}`).join(', ');
  return `only ${a.games} ${a.games === 1 ? 'game' : 'games'} here${played && `: ${played}`}`;
}

/** A move to light up in the list: the one played in the game ("played"), the next one of a loaded line ("next"). */
export interface WorldMark { uci: string; san: string; label: string }

/**
 * The rows to show: the most played ones, plus the marked move when it is further down the list. `missing`: the
 * marked move is not in the list at all ('never' when the list holds every move played here, else 'rare').
 */
export function worldRows(a: WorldAnswer, rows: number, mark?: WorldMark): { shown: WorldMove[]; missing: 'never' | 'rare' | null } {
  const shown = a.moves.slice(0, rows);
  if (!mark || shown.some((m) => m.uci === mark.uci)) return { shown, missing: null };
  const further = a.moves.find((m) => m.uci === mark.uci);
  if (further) return { shown: [...shown, further], missing: null };
  return { shown, missing: a.moves.length < WORLD_TOP ? 'never' : 'rare' };
}

/** White wins, draws, black wins, as one thin bar. */
function Results({ m }: { m: Pick<WorldMove, 'white' | 'draws' | 'black'> }) {
  const all = m.white + m.draws + m.black;
  const w = share(m.white, all);
  const d = share(m.draws, all);
  return (
    <span
      className="flex h-2 w-14 shrink-0 overflow-hidden rounded-full ring-1 ring-line/70"
      title={`White won ${w}% · draws ${d}% · Black won ${Math.max(0, 100 - w - d)}%`}
    >
      <span style={{ width: `${w}%`, background: '#eeeeee' }} />
      <span style={{ width: `${d}%`, background: '#8b8b8b' }} />
      <span className="flex-1" style={{ background: '#2b2b2b' }} />
    </span>
  );
}

// how many rows the list had last (0: the quiet line), on whichever page: the shape it keeps while it looks up
let lastRows = 0;

/** The most played moves that are listed. */
const ROWS = 5;

export function WorldMoves({ fen, onPick, mark }: {
  fen: string;
  /** play a move from the list */
  onPick: (uci: string) => void;
  mark?: WorldMark;
}) {
  useEffect(() => { void shipAllWorlds(); }, []);
  const { answer } = useWorld(fen);
  const line = answer && worldLine(answer);
  const { shown, missing } = answer && line === null ? worldRows(answer, ROWS, mark) : { shown: [], missing: null };
  const [kept, setKept] = useState(lastRows);
  const now = answer ? shown.length + (missing ? 1 : 0) : kept;
  useEffect(() => {
    lastRows = now;
    setKept(now);
  }, [now]);

  if (now === 0) {
    if (!line) return null;
    const settings = answer?.status === 'no-key' || answer?.status === 'refused';
    return (
      <p className={cx(PANEL_PART, 'flex min-w-0 items-center gap-1.5 text-xs text-muted')} title={`Worldwide: ${line}`}
        aria-label="Worldwide moves" data-world="line">
        <Globe size={13} className="shrink-0" aria-hidden />
        <span className="truncate">Worldwide: {line}</span>
        {settings && <Link to="/settings#keys" className="shrink-0 text-accent hover:underline">Settings</Link>}
      </p>
    );
  }
  return (
    <section className={cx(PANEL_PART, 'text-sm')} aria-label="Worldwide moves" aria-busy={!answer || undefined} data-world="list">
      <div className="mb-1 flex items-center gap-1.5 text-xs text-muted" title={WORLD_SOURCE}>
        <Globe size={13} aria-hidden />
        <span className="font-medium text-ink">Worldwide</span>
        {answer && <span>· {compactCount(answer.games)} games</span>}
      </div>
      <ul className="space-y-0.5">
        {/* still looking: the same rows, empty */}
        {!answer && Array.from({ length: now }, (_, i) => (
          <li key={i} className="flex h-7 items-center px-2" aria-hidden><span className="h-2 w-full rounded-full bg-ink/[0.05]" /></li>
        ))}
        {shown.map((m) => {
          const pct = share(m.games, answer!.games);
          const lit = !!mark && m.uci === mark.uci;
          return (
            <li key={m.uci}>
              <button type="button" onClick={() => onPick(m.uci)}
                className={cx('relative flex h-7 w-full items-center gap-2 overflow-hidden rounded-lg px-2 text-left hover:bg-raised', lit && 'ring-1 ring-ink/40')}
                {...(lit ? { 'data-world-mark': mark!.label } : {})}
              >
                <span className="absolute inset-y-0 left-0 bg-ink/[0.07]" style={{ width: `${pct}%` }} aria-hidden />
                <span className="relative w-14 shrink-0 font-semibold">{m.san}</span>
                <span className="relative w-10 shrink-0 text-right tabular-nums">{pct < 1 ? '<1' : pct}%</span>
                <span className="relative flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted tabular-nums">
                  {compactCount(m.games)}
                  {lit && <span className="rounded bg-ink/10 px-1 text-[10px] font-semibold uppercase tracking-wide text-ink">{mark!.label}</span>}
                </span>
                <span className="relative"><Results m={m} /></span>
              </button>
            </li>
          );
        })}
        {mark && missing && (
          <li className="flex h-7 items-center gap-1 px-2 text-xs text-muted" data-world-mark={mark.label}>
            <span className="font-semibold text-ink">{mark.san}</span> ({mark.label}) · {missing === 'never' ? 'nobody has played it here' : 'rarely played here'}
          </li>
        )}
      </ul>
    </section>
  );
}
