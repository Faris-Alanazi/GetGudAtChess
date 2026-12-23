// "Am I getting better?", the tab "Months" of Progress, for blitz or for rapid: what really changed in the latest month against
// the three before, and, folded away, everything measured for each of the last six months. Better and worse are only said when
// luck would hardly make the change (eval/monthly.ts). Saved analyses only; no engine runs.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { CalendarRange } from 'lucide-react';
import { UMBRELLA_NAMES, eligibleGames } from '../../eval';
import { mixNote, settingsIn } from '../../eval/engineMix';
import type { MonthUnit } from '../../eval/compare';
import { cellText, clockWords, summaryWords } from '../../eval/monthWords';
import {
  MONTHS_SHOWN, SUMMARY_MIN_GAMES, monthSummary, monthlyTable, mostPlayed,
  type Month, type MonthCell, type MonthRow, type MonthTable, type MonthlySpeed,
} from '../../eval/monthly';
import { monthWord } from '../../eval/partWords';
import type { Book } from '../../core/openings';
import { useApp } from '../../store/useApp';
import { Badge, Card } from '../kit';
import { Changes, Dot } from './Changes';
import { FoldList, FoldRow, SpeedSwitch, shortDate, useSpeed } from './parts';

const GROUP_NAMES: Record<string, string> = {
  results: 'Results', accuracy: 'Accuracy', mistakes: 'Mistakes a game', spots: 'Weak spots a game', ...UMBRELLA_NAMES,
};

const monthName = (m: Month) => new Date(m.from).toLocaleDateString(undefined, { month: 'short' });

function Cell({ c, unit }: { c: MonthCell; unit: MonthUnit }) {
  const text = cellText(c.value, unit);
  // the word, not an arrow: fewer blunders is better, and an arrow up beside a smaller number reads wrong
  if (c.trend) return <span className={`font-medium ${c.trend === 'better' ? 'text-good' : 'text-warn'}`}><span className="text-xs">{c.trend}</span> {text}</span>;
  return <span className={c.solid ? '' : 'text-muted/70'}>{text}</span>;
}

function BigTable({ table }: { table: MonthTable }) {
  // the months before his first game say nothing
  const first = Math.max(0, table.months.findIndex((m) => m.games > 0));
  const months = table.months.slice(first);
  // on a phone not every month fits: begin at the latest ones
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, []);
  const groups: { id: string; rows: MonthRow[] }[] = [];
  for (const r of table.rows) {
    const last = groups[groups.length - 1];
    if (last && last.id === r.group) last.rows.push(r);
    else groups.push({ id: r.group, rows: [r] });
  }
  return (
    <>
      <div ref={box} className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm tabular">
          <thead>
            <tr className="text-left">
              <th className="sticky left-0 bg-surface px-1 py-1" />
              {months.map((m) => (
                <th key={m.id} className="px-2 py-1 text-right font-medium">
                  <div>{monthName(m)}</div>
                  <div className="text-xs font-normal text-muted">{m.few ? <Badge>few games</Badge> : `${m.games} games`}</div>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.id}>
              <tr>
                <th colSpan={months.length + 1} className="px-1 pb-1 pt-4 text-left text-xs font-semibold text-muted">
                  {/* the cell is as wide as the table and cannot stay in view; its name can */}
                  <span className="sticky left-1">{GROUP_NAMES[g.id] ?? g.id}</span>
                </th>
              </tr>
              {g.rows.map((r) => (
                <tr key={r.id} className="border-t border-line/40">
                  <th scope="row" className="sticky left-0 max-w-[8.5rem] bg-surface px-1 py-1.5 text-left font-normal sm:max-w-[16rem]">
                    <span className="flex items-center"><Dot spot={r.spot} /><span className="sm:truncate" title={r.name}>{r.name}</span></span>
                  </th>
                  {r.cells.slice(first).map((c, i) => (
                    <td key={months[i].id} className="whitespace-nowrap px-2 py-1.5 text-right"><Cell c={c} unit={r.unit} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Better or worse here: than the month before. Grey: too few to compare.</p>
    </>
  );
}

/** Counted when he opens it: six months of everything takes a moment. */
function AllMonths({ book, speed, now }: Shown) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const table = useMemo(() => monthlyTable(games, analyses, speed, now, book), [games, analyses, speed, now, book]);
  return <BigTable table={table} />;
}

interface Shown { book: Book | null; speed: MonthlySpeed; now: number }

function TheMonth({ book, speed, now }: Shown) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const s = useMemo(() => monthSummary(games, analyses, speed, now, book), [games, analyses, speed, now, book]);
  // the first day of the oldest month shown
  const from = useMemo(() => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth() - MONTHS_SHOWN + 1, 1).getTime(); }, [now]);
  const counted = useMemo(() => eligibleGames(games, analyses, speed).filter((g) => g.playedAt >= from), [games, analyses, speed, from]);
  // the months shown mix engine settings (a re-check goes newest first): say so, since a deeper look finds more mistakes
  const mix = useMemo(() => mixNote(settingsIn(counted, analyses, from, now + 1), shortDate), [counted, analyses, from, now]);
  if (!counted.length) return <p className="text-sm text-muted">No analysed {speed} games in the last {MONTHS_SHOWN} months.</p>;
  const month = s ? monthWord(s.month) : '';
  const clock = s ? clockWords(s, month) : null;
  return (
    <>
      {s ? (
        <>
          <p className="text-lg font-semibold">{summaryWords(s, month)}</p>
          <p className="mb-2 text-sm text-muted tabular">
            {s.month.games} {speed} games in {month}, against {s.baseGames} in the {s.baseMonths === 1 ? 'month' : `${s.baseMonths} months`} before.{clock && ` ${clock}`}
          </p>
          <Changes items={[...s.main, ...s.spots]} now={month} />
        </>
      ) : <p className="text-sm text-muted">Too few games to compare two months yet: one month needs {SUMMARY_MIN_GAMES} analysed {speed} games.</p>}
      <div className="mt-3">
        <FoldList><FoldRow title="All numbers, month by month"><AllMonths book={book} speed={speed} now={now} /></FoldRow></FoldList>
      </div>
      {(s || mix) && (
        <p className="mt-3 text-xs text-muted">{s && 'Better and Worse only stand where luck would hardly make such a change. '}{mix && <span data-engine-mix>{mix}</span>}</p>
      )}
    </>
  );
}

export function MonthByMonth({ book, now }: Omit<Shown, 'speed'>) {
  const games = useApp((s) => s.games);
  const [wanted, setSpeed] = useSpeed();
  const usual = useMemo(() => mostPlayed(games), [games]);
  const speed = wanted === 'all' ? usual : wanted;
  return (
    <Card title="Am I getting better?" icon={CalendarRange} action={<SpeedSwitch value={speed} onChange={setSpeed} both={false} />}>
      <TheMonth key={speed} book={book} speed={speed} now={now} />
    </Card>
  );
}
