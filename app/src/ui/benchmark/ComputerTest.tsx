import { useMemo } from 'react';
import { useApp } from '../../store/useApp';
import { readEngineSettings } from '../../engine/settings';
import { engineCountHere } from '../../engine/workers';
import { gameStats, type BenchResult } from '../../engine/estimate';
import { BenchmarkPanel } from './BenchmarkPanel';

/** "Test my computer" with the chosen engine, its engine count and the real counts of the saved games. */
export default function ComputerTest({ bare = false, onSaved }: { bare?: boolean; onSaved?: (r: BenchResult) => void } = {}) {
  const settings = useApp((s) => s.settings);
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const { engine } = readEngineSettings(settings);
  const stats = useMemo(() => gameStats(games, analyses), [games, analyses]);
  return <BenchmarkPanel key={engine} engine={engine} workers={engineCountHere(engine, settings.analysisWorkers)} stats={stats} bare={bare} onSaved={onSaved} />;
}
