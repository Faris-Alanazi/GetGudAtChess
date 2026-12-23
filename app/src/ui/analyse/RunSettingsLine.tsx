// The Analyse page's one line with every setting that shapes an analysis: the engine, the strength in plain words with
// its search size, the lines the grading compares, the engines at once and the hourly rest, with the time the waiting
// games take. "Change" opens the controls right there; they are the same settings as on the Settings page.
import { useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { ENGINE_BUILDS, type EngineKind } from '../../engine/files';
import { GRADING_LINES, STRENGTHS, STRENGTH_LABEL, budgetsFor, type GradingLines, type Strength } from '../../engine/presets';
import { readEngineSettings } from '../../engine/settings';
import { formatDuration } from '../../engine/estimate';
import { useApp } from '../../store/useApp';
import { Segmented, Toggle, cx } from '../kit';
import { EnginesAtOnce } from './EnginesAtOnce';
import { ESTIMATE_FROM, GRADING_LINES_LABEL, estimateGames, linesWords, restWords, strengthWords } from './runSettings';
import { REST_PLAN, restPlanFor, workerCount } from './runStore';

const Dot = () => <span className="text-muted" aria-hidden>·</span>;

export function RunSettingsLine({ waiting, analyses, active }: {
  waiting: GameRecord[];
  analyses: Record<string, GameAnalysis>;
  /** A run is going: a change applies to the next one. */
  active: boolean;
}) {
  const settings = useApp((s) => s.settings);
  const save = useApp((s) => s.saveSettings);
  const [open, setOpen] = useState(false);
  const set = readEngineSettings(settings);
  const engines = workerCount(settings.analysisWorkers, set.engine);
  const rest = restPlanFor(settings);
  const words = strengthWords(set.strength);
  const est = useMemo(
    () => (waiting.length
      ? estimateGames({ games: waiting, analyses, choice: { engine: set.engine, strength: set.strength, lines: set.gradingLines }, engines, rest })
      : null),
    [waiting, analyses, set.engine, set.strength, set.gradingLines, engines, rest],
  );
  return (
    <div data-run-settings>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-medium">{ENGINE_BUILDS[set.engine].label}</span>
        <Dot />
        <span><b className="font-medium">{STRENGTH_LABEL[set.strength]}</b> <span className="text-muted">({words.look}: {words.size})</span></span>
        <Dot />
        <span title="How many of the engine's best moves the marks compare.">grades the {linesWords(budgetsFor(set.strength, set.gradingLines))}</span>
        <Dot />
        <span>{engines} engine{engines === 1 ? '' : 's'} at once</span>
        <Dot />
        <span>{restWords(rest)}</span>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
          className={cx('ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm', open ? 'bg-accent/15 text-accent' : 'text-accent hover:bg-raised')}>
          <Settings2 size={14} aria-hidden /> Change
        </button>
      </div>
      {waiting.length > 0 && (
        <p className="mt-1 text-sm text-muted tabular" title={est ? ESTIMATE_FROM[est.from] : 'Run "Test my computer" in Settings, or analyse a few games, to see the time.'}>
          {waiting.length} waiting{est ? ` · about ${formatDuration(est.ms / 1000)}` : ''}
        </p>
      )}
      {open && (
        <div className="mt-3 space-y-3 rounded-xl border border-line/70 p-3" data-run-settings-panel>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<EngineKind>
              label="Engine"
              value={set.engine}
              onChange={(engine) => void save({ engine })}
              options={(['lite', 'full'] as const).map((k) => ({ value: k, label: ENGINE_BUILDS[k].label }))}
            />
            <Segmented<Strength>
              label="Strength"
              value={set.strength}
              onChange={(strength) => void save({ strength })}
              options={STRENGTHS.map((s) => ({ value: s, label: STRENGTH_LABEL[s] }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Lines graded</span>
            <Segmented<GradingLines>
              label="Lines graded"
              value={set.gradingLines}
              onChange={(gradingLines) => void save({ gradingLines })}
              options={GRADING_LINES.map((n) => ({ value: n, label: GRADING_LINES_LABEL[n] }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Engines at once</span>
            <EnginesAtOnce engine={set.engine} value={settings.analysisWorkers} onChange={(analysisWorkers) => void save({ analysisWorkers })} />
          </div>
          <Toggle
            checked={settings.analysisRest !== false}
            onChange={(on) => void save({ analysisRest: on })}
            label={`Rest ${Math.round(REST_PLAN.forMs / 60_000)} minutes after every hour`}
            help="Long runs pause so the computer can cool down."
          />
          {active && <p className="text-xs text-muted">A change applies to the next run.</p>}
        </div>
      )}
    </div>
  );
}
