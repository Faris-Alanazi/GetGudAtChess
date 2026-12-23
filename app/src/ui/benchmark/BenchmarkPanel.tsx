import { useRef, useState } from 'react';
import { Gauge, Square } from 'lucide-react';
import { Button, Card, ProgressBar } from '../kit';
import { EnginePool } from '../../core/engine/pool';
import { ENGINE_BUILDS, workerUrlFor, type EngineKind } from '../../engine/files';
import { loadBench, runBenchmark, saveBench } from '../../engine/bench';
import { STRENGTHS, STRENGTH_LABEL } from '../../engine/presets';
import { allGamesSeconds, formatDuration, gameSeconds, positionSeconds, type AllCounts, type BenchResult } from '../../engine/estimate';

const LINES = [1, 2, 3, 5];

/**
 * "Test my computer": measures the chosen engine with all its parallel engines (about a minute at
 * most, stoppable), saves the result, and shows (a) one position by strength and lines, (b) one game,
 * (c) all saved games.
 */
export function BenchmarkPanel({ engine, workers, stats, onSaved, bare = false }: {
  engine: EngineKind;
  /** No card of its own (inside the Engine card of Settings). */
  bare?: boolean;
  workers: number;
  stats: AllCounts;
  onSaved?: (r: BenchResult) => void;
}) {
  const [result, setResult] = useState<BenchResult | null>(() => loadBench(localStorage, engine));
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const shown = result?.engine === engine ? result : loadBench(localStorage, engine);

  const start = async () => {
    const c = new AbortController();
    ctl.current = c;
    setError(null);
    setProgress({ done: 0, total: 1 });
    try {
      const r = await runBenchmark(engine, workers, {
        makePool: (k, size) => new EnginePool(size, workerUrlFor(k, false), { startTimeoutMs: 60_000 }),
        signal: c.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      saveBench(localStorage, r);
      setResult(r);
      onSaved?.(r);
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      ctl.current = null;
      setProgress(null);
    }
  };

  const perGame = stats.games ? { positions: stats.positions / stats.games, deep: stats.deep / stats.games } : { positions: 65, deep: 25 };
  const action = progress
    ? <Button size="sm" icon={Square} onClick={() => ctl.current?.abort()}>Stop</Button>
    : <Button size="sm" variant="primary" onClick={() => void start()}>{shown ? 'Test again' : 'Start'}</Button>;
  const body = (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-xs text-muted">{ENGINE_BUILDS[engine].label} · {workers} engines</p>
        {bare && action}
      </div>
      {progress && <ProgressBar value={progress.done} max={progress.total} />}
      {error && <p className="text-sm text-bad">{error}</p>}
      {shown && !progress && (
        <div className="space-y-4 text-sm">
          <table className="w-full text-right tabular-nums" aria-label="One position">
            <thead className="text-xs text-muted">
              <tr><th className="text-left font-normal">One position</th>{LINES.map((l) => <th key={l} className="font-normal">{l} line{l > 1 ? 's' : ''}</th>)}</tr>
            </thead>
            <tbody>
              {STRENGTHS.map((s) => (
                <tr key={s}>
                  <td className="text-left">{STRENGTH_LABEL[s]}</td>
                  {LINES.map((l) => <td key={l}>{formatDuration(positionSeconds(shown, s, l))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full text-right tabular-nums" aria-label="Games">
            <thead className="text-xs text-muted">
              <tr><th className="text-left font-normal" />{STRENGTHS.map((s) => <th key={s} className="font-normal">{STRENGTH_LABEL[s]}</th>)}</tr>
            </thead>
            <tbody>
              <tr><td className="text-left">One game</td>{STRENGTHS.map((s) => <td key={s}>{formatDuration(gameSeconds(shown, s, perGame))}</td>)}</tr>
              {stats.games > 0 && (
                <tr><td className="text-left">All {stats.games}</td>{STRENGTHS.map((s) => <td key={s}>{formatDuration(allGamesSeconds(shown, s, stats))}</td>)}</tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
  return bare ? body : <Card title="Test my computer" icon={Gauge} action={action}>{body}</Card>;
}
