// Numbers before and now (a month, a week), one row each, in the look of the table on the Overview. What really changed stands
// on top and has a word; without one a change can be luck (eval/compare.ts).
import type { SpotId } from '../../contracts/types';
import { spotLine } from '../../eval';
import type { SummaryItem } from '../../eval/compare';
import { cellText } from '../../eval/monthWords';
import { LINE_COLOR } from '../../framework/lines';
import { Badge } from '../kit';

/** The colour of a weak spot's question, in front of its name. */
export function Dot({ spot }: { spot?: SpotId }) {
  if (!spot) return null;
  return <i aria-hidden className="mr-1.5 inline-block size-2 shrink-0 rounded-full" style={{ background: LINE_COLOR[spotLine(spot).tone] }} />;
}

const COLUMN = 'w-16 text-right sm:w-24';

/** `now`: the name of the later time ("December", "This week"). */
export function Changes({ items, now }: { items: SummaryItem[]; now: string }) {
  const rows = [...items].sort((a, b) => Number(!!b.verdict) - Number(!!a.verdict));
  return (
    <div>
      <p className="mb-1.5 flex justify-end px-3 text-xs text-muted" aria-hidden><span className={COLUMN}>Before</span><span className={COLUMN}>{now}</span></p>
      <div className="overflow-hidden rounded-xl border border-line/70">
        <table className="w-full tabular">
          <thead className="sr-only"><tr><th>Number</th><th>Real change</th><th>Before</th><th>{now}</th></tr></thead>
          <tbody className="divide-y divide-line/60">
            {rows.map((x) => (
              <tr key={x.id}>
                <th scope="row" className="h-11 py-1.5 pl-3 pr-2 text-left font-medium">
                  <span className="flex items-center"><Dot spot={x.spot} />{x.name}{x.spot && <span className="font-normal text-muted">, times a game</span>}</span>
                </th>
                <td className="w-px whitespace-nowrap">
                  {x.verdict && <Badge tone={x.verdict === 'better' ? 'good' : 'warn'}>{x.verdict === 'better' ? 'Better' : 'Worse'}</Badge>}
                </td>
                <td className="w-16 text-right text-sm text-muted sm:w-24">{cellText(x.from, x.unit)}</td>
                <td className="w-[76px] pr-3 text-right text-sm font-semibold sm:w-[108px]">{cellText(x.to, x.unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
