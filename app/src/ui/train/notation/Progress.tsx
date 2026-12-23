// How he is getting on, per mode and per side: White's view and Black's view are separate skills, side by side.
// Find the square: one plain line per side ("Black's view: 9 squares still slow, down from 14 last week"), the squares
// mastered and how even he is (his slowest 10% of squares against his fastest 10%); then two heat maps per side,
// Speed (the right answers only) and Misses (wrong clicks only), with the pairs he mixes up; then the time per day.
// Play the move: each side's pieces, slowest first, with their misses apart; then the time per day.
// Time-outs (no answer in a minute) are counted apart from both. The numbers: notation/progress.ts, skill.ts, stats.ts.
import { useMemo } from 'react';
import type { Color } from '../../../contracts/types';
import { mixups, progressOf, WEEK_MS, type Mixup, type SideProgress } from '../../../notation/progress';
import { buildSkill, type SideSkill } from '../../../notation/skill';
import { dailyTotals, pieceTotals, type DayTotal } from '../../../notation/stats';
import { seconds } from '../../../notation/timing';
import type { NotationAnswer, NotationMode } from '../../../notation/types';
import { useSkills, type Skills } from './useSkills';

const SIDES: Color[] = ['white', 'black'];
/** The Misses map is at its reddest from this recent share of misses on a square. */
const MISS_RED = 0.3;

/** Average time per day (line) and the share of misses (bars), the last 30 days he trained. */
export function DayChart({ days }: { days: DayTotal[] }) {
  const shown = days.slice(-30);
  if (!shown.length) return <p className="text-sm text-muted">Nothing yet.</p>;
  const W = 320, H = 90, P = 6;
  const maxMs = Math.max(1000, ...shown.map((d) => d.avgMs ?? 0));
  const x = (i: number) => (shown.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (shown.length - 1));
  const y = (ms: number) => H - 18 - ((H - 30) * ms) / maxMs;
  const pts = shown.map((d, i) => (d.avgMs == null ? null : `${x(i)},${y(d.avgMs)}`)).filter(Boolean).join(' ');
  const bw = Math.max(3, Math.min(14, (W - 2 * P) / shown.length - 2));
  const last = shown[shown.length - 1];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
        aria-label={`Average time per day. Last day: ${seconds(last.avgMs)}, ${Math.round(last.missRate * 100)}% missed.`}>
        {shown.map((d, i) => (
          <rect key={d.day} x={x(i) - bw / 2} y={H - 12 - 20 * d.missRate} width={bw} height={Math.max(1, 20 * d.missRate)}
            fill="var(--color-bad)" opacity={0.55}><title>{`${d.day}: ${Math.round(d.missRate * 100)}% missed${d.timeouts ? `, ${d.timeouts} timed out` : ''}`}</title></rect>
        ))}
        <polyline points={pts} fill="none" stroke="var(--color-info)" strokeWidth={2.5} strokeLinejoin="round" />
        {shown.map((d, i) => d.avgMs != null && (
          <circle key={d.day} cx={x(i)} cy={y(d.avgMs)} r={3.5} fill="var(--color-info)">
            <title>{`${d.day}: ${seconds(d.avgMs)}, ${d.n} answers`}</title>
          </circle>
        ))}
        <text x={P} y={10} fontSize={10} fill="currentColor" opacity={0.6}>{seconds(maxMs)}</text>
        <text x={W - P} y={H - 1} fontSize={10} textAnchor="end" fill="currentColor" opacity={0.6}>{last.day.slice(5)}</text>
        {shown.length > 1 && <text x={P} y={H - 1} fontSize={10} fill="currentColor" opacity={0.6}>{shown[0].day.slice(5)}</text>}
      </svg>
      <figcaption className="flex gap-4 text-xs text-muted">
        <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-info align-middle" />Time</span>
        <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-bad/60 align-middle" />Missed</span>
      </figcaption>
    </figure>
  );
}

/** 0 (green) to 1 (red). */
function heat(k: number): string {
  return `hsl(${Math.round(120 - 120 * Math.min(1, Math.max(0, k)))} 60% 55%)`;
}

/** "White" or "Black", with a dot in the side's colour as on the buttons left of the board. */
function SideName({ side }: { side: Color }) {
  return (
    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
      <span className="block h-2.5 w-2.5 rounded-full border border-[#5f6368]" style={{ background: side === 'white' ? '#F5EBDD' : '#111315' }} />
      {side === 'white' ? 'White' : 'Black'}
    </p>
  );
}

/** The squares in reading order with that side at the bottom. */
function squaresSeenFrom(side: Color): string[] {
  return side === 'white'
    ? [8, 7, 6, 5, 4, 3, 2, 1].flatMap((r) => [...'abcdefgh'].map((f) => `${f}${r}`))
    : [1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [...'hgfedcba'].map((f) => `${f}${r}`));
}

/**
 * A side's 64 squares, seen from that side. Speed: the recent time of the right answers, green (fast) to red (slow),
 * on one scale for both sides so they can be compared. Misses: only the squares he has missed light up, by the recent
 * share of misses (yellow to red), fading as he gets them right again.
 */
function HeatMap({ side, kind, skill, lo, hi }: { side: Color; kind: 'speed' | 'miss'; skill: SideSkill; lo: number; hi: number }) {
  return (
    <div className="grid grid-cols-8 overflow-hidden rounded-md border border-line" data-testid={`nt-heat-${kind}-${side}`}
      role="img" aria-label={`${kind === 'speed' ? 'Speed' : 'Misses'}, ${side === 'white' ? "White's" : "Black's"} view`}>
      {squaresSeenFrom(side).map((sq) => {
        const q = skill.squares[sq];
        let bg = 'var(--color-raised, #2a2a2a)', title = `${sq}: not asked yet`, shown = false;
        if (q.lastSeq >= 0) {
          const out = q.timeouts ? `, ${q.timeouts} timed out` : '';
          if (kind === 'speed') {
            title = q.avgMs == null ? `${sq}: no right answer yet${out}` : `${sq}: ${seconds(q.avgMs)} lately, ${q.n - q.misses} right${out}`;
            if (q.avgMs != null) { bg = heat(hi > lo ? (q.avgMs - lo) / (hi - lo) : 0); shown = true; }
          } else {
            title = `${sq}: missed ${q.misses} of ${q.n}${out}`;
            if (q.misses) { bg = `hsl(${Math.round(55 - 55 * Math.min(1, q.missRate / MISS_RED))} 75% 55%)`; shown = true; }
          }
        }
        return (
          <div key={sq} className="flex aspect-square items-center justify-center text-[8px] leading-none text-black/60"
            style={{ background: bg }} title={title} data-square={sq} data-misses={kind === 'miss' ? q.misses : undefined}>
            {shown ? sq : ''}
          </div>
        );
      })}
    </div>
  );
}

/** One side's plain line, with the squares mastered and how even he is. */
function SideLine({ p }: { p: SideProgress }) {
  const e = p.evenness;
  return (
    <div className="min-w-0" data-testid={`nt-line-${p.side}`}>
      <p className="text-[13px] leading-snug">{p.line}</p>
      {p.skill.targetMs != null && (
        <p className="text-xs text-muted tabular">
          {`Mastered ${p.mastered.length} of 64`}
          {e && ` · slowest 10% ${seconds(e.slowMs)}, fastest 10% ${seconds(e.fastMs)}`}
          {p.skill.timeouts > 0 && ` · ${p.skill.timeouts} timed out`}
        </p>
      )}
    </div>
  );
}

function MixupList({ side, list }: { side: Color; list: Mixup[] }) {
  if (!list.length) return null;
  return (
    <div className="mt-1 text-xs" data-testid={`nt-mixups-${side}`}>
      <p className="text-muted">Mixed up</p>
      <ol aria-label={`Mixed up, ${side}`}>
        {list.map((m) => (
          <li key={`${m.asked}${m.picked}`} className="flex justify-between gap-2 tabular">
            <b>{m.asked} → {m.picked}</b>
            <span className="text-muted">{m.times === 1 ? 'once' : `${m.times} times`}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** How many answers (oldest first) came before `at`. */
function countBefore(list: NotationAnswer[], at: number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Find the square: the plain lines, the Speed and Misses maps, the mixed-up pairs. */
function SquareProgress({ history, skills }: { history: NotationAnswer[]; skills: Skills }) {
  // his skills a week ago: worked out again only when another answer becomes a week old
  const older = countBefore(history, Date.now() - WEEK_MS);
  const lastOld = older ? history[older - 1] : null;
  const weekAgo = useMemo(() => {
    if (!older) return null;
    const list = history.slice(0, older);
    return { white: buildSkill(list, 'white'), black: buildSkill(list, 'black') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [older, lastOld]);
  const prog = useMemo(() => ({
    white: progressOf(skills.white, weekAgo?.white ?? null),
    black: progressOf(skills.black, weekAgo?.black ?? null),
  }), [skills, weekAgo]);
  const mixed = useMemo(() => ({ white: mixups(history, 'white'), black: mixups(history, 'black') }), [history]);
  const avgs = SIDES.flatMap((s) => Object.values(skills[s].squares).flatMap((q) => (q.avgMs == null ? [] : [q.avgMs])));
  const lo = Math.min(...avgs), hi = Math.max(...avgs);
  return (
    <>
      <section className="space-y-1.5 border-t border-line px-3 py-2.5">
        <h2 className="text-[13px] font-semibold text-muted">How you are doing</h2>
        {SIDES.map((side) => <SideLine key={side} p={prog[side]} />)}
      </section>
      <section className="border-t border-line px-3 py-2.5">
        <h2 className="mb-1.5 text-[13px] font-semibold text-muted">Speed <span className="font-normal">(right answers only)</span></h2>
        <div className="grid grid-cols-2 gap-2.5">
          {SIDES.map((side) => {
            const slow = Object.entries(skills[side].squares).filter(([, q]) => q.avgMs != null)
              .sort(([, a], [, b]) => b.avgMs! - a.avgMs!).slice(0, 3);
            return (
              <div key={side} className="min-w-0">
                <SideName side={side} />
                <HeatMap side={side} kind="speed" skill={skills[side]} lo={lo} hi={hi} />
                {slow.length > 0 && (
                  <ol className="mt-1 space-y-0.5 text-xs" aria-label={`Slowest squares, ${side}`}>
                    {slow.map(([sq, q]) => (
                      <li key={sq} className="flex justify-between gap-2 tabular"><b>{sq}</b><span className="text-muted">{seconds(q.avgMs)}</span></li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <section className="border-t border-line px-3 py-2.5">
        <h2 className="mb-1.5 text-[13px] font-semibold text-muted">Misses <span className="font-normal">(wrong clicks)</span></h2>
        <div className="grid grid-cols-2 gap-2.5">
          {SIDES.map((side) => (
            <div key={side} className="min-w-0">
              <SideName side={side} />
              <HeatMap side={side} kind="miss" skill={skills[side]} lo={0} hi={1} />
              <MixupList side={side} list={mixed[side]} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Play the move: each side's pieces, slowest first: the time of the right answers, and the misses apart. */
function PieceProgress({ answers }: { answers: NotationAnswer[] }) {
  const rows = useMemo(() => ({
    white: pieceTotals(answers.filter((a) => a.side === 'white')),
    black: pieceTotals(answers.filter((a) => a.side === 'black')),
  }), [answers]);
  const times = [...rows.white, ...rows.black].flatMap((r) => (r.avgMs == null ? [] : [r.avgMs]));
  const lo = Math.min(...times), hi = Math.max(...times);
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {SIDES.map((side) => (
        <div key={side} className="min-w-0">
          <SideName side={side} />
          {rows[side].length ? (
            <ol className="space-y-1.5 text-xs" aria-label={`Slowest pieces, ${side}`}>
              {rows[side].map((r) => {
                const extra = [r.misses ? `${r.misses} missed` : '', r.timeouts ? `${r.timeouts} timed out` : ''].filter(Boolean).join(', ');
                return (
                  <li key={r.piece} title={`${r.n} answers${extra ? `, ${extra}` : ''}`}>
                    <div className="flex justify-between gap-2 tabular">
                      <span className="capitalize">{r.piece}</span>
                      <span className="truncate text-muted">{seconds(r.avgMs)}{extra ? `, ${extra}` : ''}</span>
                    </div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-raised">
                      {r.avgMs != null && (
                        <div className="h-full rounded-full"
                          style={{ width: `${Math.max(8, (100 * r.avgMs) / Math.max(1, hi))}%`, background: heat(hi > lo ? (r.avgMs - lo) / (hi - lo) : 0) }} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-xs text-muted">Nothing yet.</p>
          )}
        </div>
      ))}
    </div>
  );
}

/** The progress sections of the page's panel, under this session's numbers. */
export function Progress({ mode, history }: { mode: NotationMode; history: NotationAnswer[] }) {
  const skills = useSkills(history);
  const mine = useMemo(() => history.filter((a) => a.mode === mode), [history, mode]);
  const days = useMemo(() => ({ white: dailyTotals(history, mode, 'white'), black: dailyTotals(history, mode, 'black') }), [history, mode]);
  return (
    <>
      {mine.length > 0 && (mode === 'square' ? <SquareProgress history={history} skills={skills} /> : (
        <section className="border-t border-line px-3 py-2.5">
          <h2 className="mb-1.5 text-[13px] font-semibold text-muted">Slowest pieces</h2>
          <PieceProgress answers={mine} />
        </section>
      ))}
      <section className="space-y-2 border-t border-line px-3 py-2.5">
        <h2 className="text-[13px] font-semibold text-muted">Time per day</h2>
        {SIDES.map((side) => (
          <div key={side}>
            <SideName side={side} />
            <DayChart days={days[side]} />
          </div>
        ))}
      </section>
    </>
  );
}
