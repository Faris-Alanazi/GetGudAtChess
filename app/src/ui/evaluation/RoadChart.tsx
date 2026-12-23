// The big chart of "Where am I going?": his rating so far, today, the forecast with its likely range, the goal and what the
// goal needs. The names stand on the lines themselves. Moving over it (or the arrow keys) reads any day. Where everything
// stands is worked out in roadPicture.ts.
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { likelyAt, type Road } from '../../eval';
import { cx } from '../kit';
import { longDate } from './parts';
import { WIDE, nextSpot, roadPicture, spotAt, type RoadPicture, type Spot, type View } from './roadPicture';

const HEIGHT = 300;
const GOLD = 'var(--color-accent)', QUIET = 'var(--color-muted)', INK = 'var(--color-ink)', PAPER = 'var(--color-surface)';

/** The room the chart has, so its text keeps its size at every width. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(934);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth((w) => Math.round(el.clientWidth) || w);
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [box, width];
}

/** What the picture shows, in words, for somebody who cannot see it. */
function inWords(road: Road, p: RoadPicture): string {
  const { speed, current, goal, fc } = road;
  const out = [`Your ${speed} rating: ${current ?? 'none yet'} today.`];
  if (fc.enough) {
    const a = likelyAt(road, p.to);
    out.push(`Forecast for ${longDate(p.to)}: about ${a.about}, likely between ${a.low} and ${a.high}.`);
  }
  if (goal) out.push(`Your goal: ${goal.rating} by ${longDate(goal.date)}.`);
  return out.join(' ');
}

/** One line of the small box: the number first, then what it is. */
function Line({ mark, value, name }: { mark: 'rating' | 'forecast' | 'area' | 'need' | null; value: string; name: string }) {
  return (
    <p className="flex items-baseline gap-2 whitespace-nowrap">
      <span className="flex w-4 shrink-0 items-center self-center" aria-hidden>
        {mark === 'rating' && <i className="h-0.5 w-full bg-accent" />}
        {mark === 'forecast' && <i className="w-full border-t-2 border-dashed border-accent" />}
        {mark === 'area' && <i className="h-2.5 w-full rounded-sm bg-accent/25" />}
        {mark === 'need' && <i className="h-px w-full bg-muted" />}
      </span>
      <b className="tabular">{value}</b>
      <span className="text-muted">{name}</span>
    </p>
  );
}

function Tip({ spot, width }: { spot: Spot; width: number }) {
  const { past, likely, need, t, x } = spot;
  const onLeft = x > width / 2;
  return (
    <div
      className="pointer-events-none absolute top-9 z-10 rounded-xl border border-line bg-deep/95 px-3 py-2 text-xs shadow-xl"
      style={onLeft ? { right: width - x + 12 } : { left: x + 12 }}
      role="status"
    >
      <p className="mb-1 text-muted">{longDate(t)}</p>
      {past && <Line mark="rating" value={String(past.rating)} name={`after ${past.games} game${past.games === 1 ? '' : 's'} that day`} />}
      {likely && <Line mark="forecast" value={`about ${likely.about}`} name="your forecast" />}
      {likely && <Line mark="area" value={`${likely.low} to ${likely.high}`} name="likely" />}
      {need !== null && <Line mark="need" value={String(need)} name="what the goal needs" />}
    </div>
  );
}

export function RoadChart({ road, view }: { road: Road; view: View }) {
  const [box, width] = useWidth();
  const p = useMemo(() => roadPicture(road, view, width, HEIGHT), [road, view, width]);
  const [spot, setSpot] = useState<Spot | null>(null);
  const here = spot && spot.t >= p.from && spot.t <= p.to ? { ...spot, x: p.x(spot.t) } : null;

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setSpot(null);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setSpot(nextSpot(road, p, here, e.key === 'ArrowRight' ? 1 : -1));
    }
  };
  const move = (clientX: number) => {
    const at = box.current?.getBoundingClientRect();
    if (!at) return;
    const px = clientX - at.left;
    setSpot(px < p.left - 12 || px > p.right + 12 ? null : spotAt(road, p, px));
  };
  const wide = width >= WIDE;
  return (
    <div>
      {!wide && (
        <p className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4 bg-accent" aria-hidden />Your rating</span>
          {p.forecast && <span className="inline-flex items-center gap-1.5"><i className="w-4 border-t-2 border-dashed border-accent" aria-hidden />Your forecast</span>}
          {p.forecast && <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-4 rounded-sm bg-accent/25" aria-hidden />Likely range</span>}
          {p.need && <span className="inline-flex items-center gap-1.5"><i className="h-px w-4 bg-muted" aria-hidden />What the goal needs</span>}
          {p.goal && <span className="inline-flex items-center gap-1.5"><i className="w-4 border-t border-dashed border-muted" aria-hidden />Your goal{p.goal.beyond ? ' (higher than this picture)' : ''}</span>}
        </p>
      )}
      <div
        ref={box}
        className="relative touch-pan-y rounded-lg focus-visible:outline-offset-4"
        tabIndex={0}
        role="img"
        aria-label={inWords(road, p)}
        onPointerMove={(e) => move(e.clientX)}
        onPointerDown={(e) => move(e.clientX)}
        onPointerLeave={() => setSpot(null)}
        onBlur={() => setSpot(null)}
        onKeyDown={keys}
      >
        <svg width={p.width} height={p.height} className="block max-w-full select-none" fontSize={12} aria-hidden>
          {p.grid.map((g) => (
            <g key={g.rating}>
              <line x1={p.left} x2={p.right} y1={g.y} y2={g.y} stroke="var(--color-line)" />
              <text x={p.left - 8} y={g.y + 4} textAnchor="end" fill={QUIET} className="tabular">{g.rating}</text>
            </g>
          ))}
          {p.months.map((m) => <text key={m.x} x={m.x} y={p.height - 6} textAnchor="middle" fill={QUIET}>{m.label}</text>)}

          {p.forecast && <path d={p.forecast.area} fill={GOLD} opacity={0.14} />}
          {p.goal && <line x1={p.left} x2={p.goal.flag ?? p.right} y1={p.goal.y} y2={p.goal.y} stroke={QUIET} strokeWidth={1.5} strokeDasharray="5 4" />}
          {p.need && <path d={p.need} fill="none" stroke={QUIET} strokeWidth={1.25} />}
          <line x1={p.today} x2={p.today} y1={p.top - 6} y2={p.bottom} stroke={QUIET} strokeWidth={1} opacity={0.7} />
          <text x={p.today} y={p.top - 13} textAnchor="middle" fill={INK} fontWeight={600}>Today</text>
          {p.forecast && <path d={p.forecast.line} fill="none" stroke={GOLD} strokeWidth={2} strokeDasharray="7 5" strokeLinecap="round" />}
          {p.rating && <path d={p.rating} fill="none" stroke={GOLD} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {!p.forecast && road.current !== null && <text x={p.today + 14} y={p.y(road.current) + (p.need ? 22 : 4)} fill={QUIET}>No forecast yet</text>}

          {p.goal && <Flag x={p.goal.flag ?? p.right} y={p.goal.y} />}
          {road.current !== null && <circle cx={p.today} cy={p.y(road.current)} r={4.5} fill={GOLD} stroke={PAPER} strokeWidth={2} />}

          {p.names.map((n) => (
            <g key={n.id}>
              {n.from !== undefined && <path d={`M${p.right + 2},${n.from}L${n.x - 4},${n.y}`} stroke={QUIET} strokeWidth={1} opacity={0.6} fill="none" />}
              {n.lines.map((l, i) => (
                <text
                  key={l}
                  x={n.x}
                  y={n.y + 4 + (i - (n.lines.length - 1) / 2) * 15}
                  textAnchor={n.anchor}
                  fill={i ? QUIET : INK}
                  fontWeight={i ? 400 : 600}
                  style={{ paintOrder: 'stroke' }}
                  stroke={PAPER}
                  strokeWidth={n.id === 'need' && n.x < p.right ? 4 : 0}
                  strokeLinejoin="round"
                >
                  {l}
                </text>
              ))}
            </g>
          ))}

          {here && (
            <g>
              <line x1={here.x} x2={here.x} y1={p.top} y2={p.bottom} stroke={INK} strokeWidth={1} opacity={0.55} />
              {here.past && <circle cx={here.x} cy={p.y(here.past.rating)} r={4.5} fill={GOLD} stroke={PAPER} strokeWidth={2} />}
              {here.likely && <circle cx={here.x} cy={p.y(here.likely.about)} r={4.5} fill={GOLD} stroke={PAPER} strokeWidth={2} />}
              {here.need !== null && <circle cx={here.x} cy={p.y(here.need)} r={3.5} fill={QUIET} stroke={PAPER} strokeWidth={2} />}
            </g>
          )}
        </svg>
        {here && <Tip spot={here} width={width} />}
      </div>
    </div>
  );
}

/** The goal: a small flag that stands on its line. */
function Flag({ x, y }: { x: number; y: number }) {
  return (
    <g className={cx('text-ink')} transform={`translate(${x},${y})`}>
      <path d="M0,0V-17" stroke={INK} strokeWidth={1.75} strokeLinecap="round" />
      <path d="M0,-17H12L9,-13L12,-9H0Z" fill={INK} />
    </g>
  );
}
