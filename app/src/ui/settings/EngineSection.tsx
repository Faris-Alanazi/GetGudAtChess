import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Cpu } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Card, Segmented, Toggle } from '../kit';
import { ENGINE_BUILDS, type EngineKind } from '../../engine/files';
import { GRADING_LINES, STRENGTHS, STRENGTH_LABEL, budgetsFor, type GradingLines, type Strength } from '../../engine/presets';
import { BOARD_TIMES, type EngineSettings } from '../../engine/settings';
import { formatDuration, type AllCounts, type BenchResult } from '../../engine/estimate';
import { useApp } from '../../store/useApp';
import { EnginesAtOnce } from '../analyse/EnginesAtOnce';
import { REST_PLAN, restPlanFor, workerCount } from '../analyse/runStore';
import { ESTIMATE_FROM, GRADING_LINES_LABEL, GRADING_LINES_NOTE, estimateGames, estimatePositions, linesWords, strengthWords } from '../analyse/runSettings';
import ComputerTest from '../benchmark/ComputerTest';

/** Where "Test my computer" lives: the Engine card of Settings, opened. */
export const BENCH_PATH = '/settings?test=computer';

/**
 * Settings: the one "Engine" card. Everything that shapes an analysis (engine, strength with its search size and the
 * time it takes, the lines the grading compares, engines at once, the hourly rest), then the analysis board's lines and
 * time, the switches passed in as children, and "Test my computer" folded at the bottom.
 */
export function EngineSection({ value, onChange, bench, stats, children }: {
  value: EngineSettings;
  onChange: (p: Partial<EngineSettings>) => void;
  /** The saved test for the chosen engine, if any. */
  bench: BenchResult | null;
  stats: AllCounts;
  children?: ReactNode;
}) {
  const settings = useApp((s) => s.settings);
  const save = useApp((s) => s.saveSettings);
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const { search } = useLocation();
  const [testOpen, setTestOpen] = useState(() => new URLSearchParams(search).get('test') === 'computer');
  const testRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (new URLSearchParams(search).get('test') === 'computer') {
      setTestOpen(true);
      testRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [search]);
  // a test run on this page counts at once (it is saved, and the estimate reads it again)
  const [fresh, setFresh] = useState<BenchResult | null>(null);
  const tested = !!(fresh?.engine === value.engine ? fresh : bench);

  const engines = workerCount(settings.analysisWorkers, value.engine);
  const rest = restPlanFor(settings);
  const choice = { engine: value.engine, strength: value.strength, lines: value.gradingLines };
  const estimate = useMemo(() => {
    if (!stats.games) return null;
    const one = estimatePositions({ positions: [Math.round(stats.positions / stats.games)], analyses, choice, engines });
    const all = estimateGames({ games, analyses, choice, engines, rest });
    return one && all ? { text: `${formatDuration(one.ms / 1000)} a game · all ${stats.games}: ${formatDuration(all.ms / 1000)}`, from: all.from } : null;
    // `fresh` makes a new computer test count at once
  }, [stats, games, analyses, value.engine, value.strength, value.gradingLines, engines, rest, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const words = strengthWords(value.strength);
  return (
    <Card title="Engine" icon={Cpu}>
      <div className="space-y-3">
        <Segmented<EngineKind>
          label="Engine"
          value={value.engine}
          onChange={(engine) => onChange({ engine })}
          options={(['lite', 'full'] as const).map((k) => ({ value: k, label: ENGINE_BUILDS[k].label }))}
        />
        <div>
          <Segmented<Strength>
            label="Game Review strength"
            value={value.strength}
            onChange={(strength) => onChange({ strength })}
            options={STRENGTHS.map((s) => ({ value: s, label: STRENGTH_LABEL[s] }))}
          />
          <p className="mt-1 text-xs text-muted">
            {STRENGTH_LABEL[value.strength]} is {words.look}: {words.size}.
          </p>
          {estimate && (
            <p className="mt-0.5 text-xs text-muted" title={`${ESTIMATE_FROM[estimate.from]} New games use this. Old games keep their marks until Re-check all.`}>
              {estimate.text}
            </p>
          )}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Lines graded</span>
            <Segmented<GradingLines>
              label="Lines graded"
              value={value.gradingLines}
              onChange={(gradingLines) => onChange({ gradingLines })}
              options={GRADING_LINES.map((n) => ({ value: n, label: GRADING_LINES_LABEL[n] }))}
            />
          </div>
          <p className="mt-1 text-xs text-muted">The marks compare the {linesWords(budgetsFor(value.strength, value.gradingLines))}. {GRADING_LINES_NOTE[value.gradingLines]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Engines at once</span>
          <EnginesAtOnce engine={value.engine} value={settings.analysisWorkers} onChange={(analysisWorkers) => void save({ analysisWorkers })} />
        </div>
        <Toggle
          checked={settings.analysisRest !== false}
          onChange={(on) => void save({ analysisRest: on })}
          label={`Rest ${Math.round(REST_PLAN.forMs / 60_000)} minutes after every hour`}
          help="Long runs pause so the computer can cool down."
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Analysis board</span>
          <Segmented<number>
            label="Analysis board lines"
            value={value.boardLines}
            onChange={(boardLines) => onChange({ boardLines })}
            options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: `${n} line${n > 1 ? 's' : ''}` }))}
          />
          <Segmented<number>
            label="Analysis board time"
            value={value.boardSeconds}
            onChange={(boardSeconds) => onChange({ boardSeconds })}
            options={BOARD_TIMES.map((s) => ({ value: s, label: s ? `${s} s` : '∞' }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Play page: checking your moves</span>
          <Segmented<'fast' | 'standard'>
            label="Play page check"
            value={settings.playCheck ?? 'standard'}
            onChange={(playCheck) => void save({ playCheck })}
            options={[{ value: 'fast', label: 'Fast · under 1 s' }, { value: 'standard', label: 'Standard · about 2–3 s' }]}
          />
        </div>
        {children && <div className="divide-y divide-line/60">{children}</div>}
        <details
          id="computer-test"
          ref={testRef}
          open={testOpen}
          onToggle={(e) => setTestOpen(e.currentTarget.open)}
          className="border-t border-line/60 pt-3"
        >
          <summary className="cursor-pointer text-sm">Test my computer{!estimate && !tested && <span className="text-xs text-muted"> · to see how long a game takes</span>}</summary>
          {testOpen && <div className="mt-3"><ComputerTest bare onSaved={setFresh} /></div>}
        </details>
      </div>
    </Card>
  );
}
