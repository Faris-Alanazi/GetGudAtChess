// Puzzle rush (/train/rush): what it is in one line, three clocks that start at once, and his last rushes. The rush itself and
// how it went run like every other session (PuzzlesPage.tsx). ?aim=<weak spots>: most of its puzzles train those.
import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { History, Infinity as Endless, Timer } from 'lucide-react';
import { focusName } from '../../eval';
import { RUSH_MODE_NAME } from '../../rush/run';
import type { RushRun } from '../../rush/types';
import { useTrainer } from '../../trainer';
import { Card, Page, Tile } from '../kit';
import { CLOCKS, aimsIn, puzzlesLink } from './address';
import { bestWords, rushRows, whyNot } from './pageWords';
import { MODE_TITLE } from './words';

export default function RushPage() {
  const { loading, error, runs, ready } = useTrainer();
  const aims = aimsIn(useLocation().search);
  const none = loading ? '' : whyNot('rush', ready);
  return (
    <Page title={MODE_TITLE.rush} back={{ to: '/', label: 'Train' }} subtitle="The puzzles get harder as you go. Three misses end it. Pick a clock to start.">
      {error && <p className="text-sm text-bad" role="alert">Something could not be read or saved: {error}</p>}
      {none && <p className="text-sm text-muted">{none}.</p>}
      {aims.length > 0 && <p className="text-sm" data-aims>Most of them train: {aims.map(focusName).join(', ')}.</p>}
      <div className="grid gap-3 sm:grid-cols-3" data-clocks={loading ? 'loading' : 'ready'}>
        {CLOCKS.map((clock) => (
          <Tile
            key={clock}
            to={puzzlesLink({ mode: 'rush', clock, aims, start: true })}
            icon={clock === 'noclock' ? Endless : Timer}
            title={RUSH_MODE_NAME[clock]}
            status={loading ? '\u00a0' : bestWords(runs, clock)}
            disabled={!!none}
          />
        ))}
      </div>
      <LastRushes runs={runs} />
    </Page>
  );
}

/** The last five; nothing before the first one. */
function LastRushes({ runs }: { runs: RushRun[] }) {
  const now = useMemo(() => Date.now(), []);
  const rows = rushRows(runs, now);
  if (!rows.length) return null;
  return (
    <Card title="Last rushes" icon={History}>
      <table className="w-full text-sm" data-rushes>
        <thead>
          <tr className="text-xs text-muted">
            <th className="pb-1 text-left font-medium"><span className="sr-only">When</span></th>
            <th className="pb-1 pl-3 text-right font-medium">Solved</th>
            <th className="w-1/3 pb-1 pl-3 text-right font-medium" title="How hard the last puzzles were">Got to level</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="py-1.5">{r.when}<span className="text-muted"> · {r.clock}</span></td>
              <td className="py-1.5 pl-3 text-right font-semibold tabular">{r.score}</td>
              <td className="py-1.5 pl-3 text-right tabular">{r.got}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
