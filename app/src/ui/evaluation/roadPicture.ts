// Everything the chart of "Where am I going?" needs, worked out in pixels and without drawing anything: his rating so far,
// the forecast with its likely range, the goal and what the goal needs, the scales, and where each name stands. RoadChart.tsx
// only draws it. The numbers come from eval/road.ts.
import { AHEAD_MONTHS, addMonths, ahead, likelyAt, type Road } from '../../eval';

const DAY = 86_400_000;

/** near: the last three months and the next three. goal: until the date of the goal. */
export type View = 'near' | 'goal';

/** One day he played: his rating after the last game of that day. */
export interface PlayDay { t: number; rating: number; games: number }

/** A name that stands at a line. `lines`: the name, and a quiet second line. `from`: where its line ends, when the name had to move away. */
export interface Name { id: 'goal' | 'need' | 'forecast' | 'rating'; x: number; y: number; anchor: 'start' | 'end'; lines: string[]; from?: number }

export interface RoadPicture {
  width: number; height: number;
  left: number; right: number; top: number; bottom: number;
  from: number; to: number;
  x: (t: number) => number;
  y: (rating: number) => number;
  days: PlayDay[];
  /** His rating so far, up to today. Empty when he has not played in this time. */
  rating: string;
  today: number;
  /** Null when there are too few games for one. */
  forecast: { line: string; area: string } | null;
  /** The straight way from today's rating to the goal; null without a goal still to reach. */
  need: string | null;
  /** The height of the goal. `beyond`: it is higher than the picture, so its line stands at the top edge. `flag`: its date, when that is in the picture. */
  goal: { y: number; beyond: boolean; flag: number | null } | null;
  grid: { rating: number; y: number }[];
  months: { x: number; label: string }[];
  names: Name[];
}

/** One entry for each day he played: a line through every single game is only noise. */
export function playDays(points: { t: number; rating: number }[]): PlayDay[] {
  const out: PlayDay[] = [];
  let day = '';
  for (const p of points) {
    const d = new Date(p.t).toDateString();
    if (d === day) {
      const last = out[out.length - 1];
      last.t = p.t;
      last.rating = p.rating;
      last.games++;
    } else out.push({ t: p.t, rating: p.rating, games: 1 });
    day = d;
  }
  return out;
}

/** The goal is far enough away for a view of its own. */
export const hasGoalView = (r: Road): boolean => !!r.goal && r.goal.date > addMonths(r.now, AHEAD_MONTHS);

/** Between two days he played further apart than this the line stays level: a rating does not move while nobody plays. */
const BREAK = 5 * DAY;

/** The round steps a scale may have. */
const STEPS = [10, 20, 50, 100, 200, 500, 1000];
/** The goal is drawn at its real height as long as that does not press the rest of the picture together more than this. */
const STRETCH = 1.9;

/** Moves names that would lie on each other apart, up and down, and keeps them inside `min` to `max`. `h`: their heights. */
export function apart(want: { y: number; h: number }[], min: number, max: number, gap = 6): number[] {
  const order = want.map((w, i) => ({ ...w, i, y: Math.min(max - w.h / 2, Math.max(min + w.h / 2, w.y)) })).sort((a, b) => a.y - b.y);
  // down from the top, then back up from the bottom
  for (let k = 1; k < order.length; k++) {
    const above = order[k - 1], me = order[k];
    me.y = Math.max(me.y, above.y + above.h / 2 + gap + me.h / 2);
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const me = order[k], below = order[k + 1];
    me.y = Math.min(me.y, below ? below.y - below.h / 2 - gap - me.h / 2 : max - me.h / 2);
  }
  const out: number[] = [];
  for (const o of order) out[o.i] = o.y;
  return out;
}

const LINE = 15;   // the height of a line of text
const NAMES = 154; // the room for the names at the right
/** Narrower than this the names have no room beside the lines: they stand above the chart (RoadChart). */
export const WIDE = 620;

export function roadPicture(road: Road, view: View, width: number, height: number): RoadPicture {
  const { now, points, goal, fc } = road;
  const current = road.current ?? 0;
  const wide = width >= WIDE;
  const left = 44, right = width - (wide ? NAMES : 10), top = 30, bottom = height - 26;

  const three = addMonths(now, -AHEAD_MONTHS);
  const whole = view === 'goal' && !!goal && hasGoalView(road);
  const from = whole ? Math.min(three, Math.max(goal.start, addMonths(now, -12))) : three;
  const to = whole ? goal.date : addMonths(now, AHEAD_MONTHS);
  const x = (t: number) => left + ((t - from) / (to - from)) * (right - left);

  // his rating so far, coming in from the left with the one he had before
  const all = playDays(points.filter((p) => p.t <= now));
  const days = all.filter((d) => d.t >= from);
  const before = all.filter((d) => d.t < from).at(-1);
  const way: { t: number; rating: number }[] = [];
  const go = (p: { t: number; rating: number }) => {
    const last = way.at(-1);
    if (last && p.t - last.t > BREAK) way.push({ t: p.t - DAY, rating: last.rating });
    way.push(p);
  };
  if (before) go({ t: from, rating: before.rating });
  days.forEach(go);
  if (way.length) way.push({ t: now, rating: current });

  // what the goal needs: straight from today's rating to the goal
  const needs = !!goal && goal.date > now && current > 0 && current < goal.rating;
  const needAt = (t: number) => current + ((t - now) / (goal!.date - now)) * (goal!.rating - current);
  const needEnd = needs ? Math.min(goal.date, to) : now;

  const end = fc.enough ? ahead(fc, (to - now) / DAY) : null;
  const core = [...way.map((p) => p.rating), ...(current ? [current] : []), ...(end ? [end.low, end.high] : []), ...(needs ? [needAt(needEnd)] : [])];
  if (!core.length) core.push(goal?.rating ?? 1000);
  let low = Math.min(...core), high = Math.max(...core);
  const span = Math.max(60, high - low);
  const fits = !!goal && Math.max(high, goal.rating) - Math.min(low, goal.rating) <= span * STRETCH;
  if (goal && (whole || fits)) {
    low = Math.min(low, goal.rating);
    high = Math.max(high, goal.rating);
  }
  const beyond = !!goal && goal.rating > high;
  const pad = Math.max(12, (high - low) * 0.07);
  const y0 = Math.max(0, low - pad), y1 = high + pad * (beyond ? 2 : 1);
  const y = (rating: number) => top + (1 - (rating - y0) / (y1 - y0)) * (bottom - top);

  const path = (pts: { t: number; rating: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.rating).toFixed(1)}`).join('');
  let forecast: RoadPicture['forecast'] = null;
  if (end) {
    const n = 48;
    const at = Array.from({ length: n + 1 }, (_, i) => now + ((to - now) * i) / n).map((t) => ({ t, ...ahead(fc, (t - now) / DAY) }));
    forecast = {
      line: path(at.map((a) => ({ t: a.t, rating: a.mid }))),
      area: `${path(at.map((a) => ({ t: a.t, rating: a.high })))}${path([...at].reverse().map((a) => ({ t: a.t, rating: a.low }))).replace('M', 'L')}Z`,
    };
  }

  const step = STEPS.find((s) => (y1 - y0) / s <= 6) ?? 2000;
  const grid: RoadPicture['grid'] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) if (y(v) > top + 8) grid.push({ rating: v, y: y(v) });

  const first = new Date(from);
  const starts: number[] = [];
  for (let k = 1; ; k++) {
    const t = new Date(first.getFullYear(), first.getMonth() + k, 1).getTime();
    if (t > to) break;
    starts.push(t);
  }
  const each = [1, 2, 3, 6, 12].find((k) => ((right - left) / Math.max(1, starts.length)) * k >= 56) ?? 12;
  const months = starts
    .filter((t) => new Date(t).getMonth() % each === 0 && x(t) >= left + 8 && x(t) <= right - 8)
    .map((t) => ({ x: x(t), label: new Date(t).toLocaleDateString(undefined, { month: 'short', ...(new Date(t).getMonth() === 0 ? { year: 'numeric' } : {}) }) }));

  const goalAt = goal && (beyond || goal.rating >= low) ? { y: beyond ? top : y(goal.rating), beyond, flag: goal.date > now && goal.date <= to ? x(goal.date) : null } : null;

  // ---------- the names ----------
  const names: Name[] = [];
  if (wide) {
    const side: { id: Name['id']; y: number; lines: string[] }[] = [];
    if (goalAt) side.push({ id: 'goal', y: goalAt.y, lines: [`Goal ${goal!.rating}${beyond ? ' ↑' : ''}`, ...(beyond ? ['higher than this picture'] : [])] });
    if (needs && needEnd === to && !whole) side.push({ id: 'need', y: y(needAt(to)), lines: ['What the goal needs'] });
    if (end) side.push({ id: 'forecast', y: y(end.mid), lines: ['Your forecast', 'and the likely range'] });
    const ys = apart(side.map((s) => ({ y: s.y, h: s.lines.length * LINE })), top - 12, bottom + 4);
    side.forEach((s, i) => names.push({ id: s.id, x: right + 20, y: ys[i], anchor: 'start', lines: s.lines, ...(Math.abs(ys[i] - s.y) > 9 ? { from: s.y } : {}) }));
    if (needs && !side.some((s) => s.id === 'need')) {
      // the line ends at the goal itself: its name stands beside it, on the side where the forecast is not
      const t = now + (needEnd - now) * 0.55;
      const under = end !== null && ahead(fc, (t - now) / DAY).mid > needAt(t);
      const long = x(needEnd) - x(now) > 330;
      names.push(under || !long
        ? { id: 'need', x: x(t) + 10, y: y(needAt(t)) + 14, anchor: 'start', lines: ['What the goal needs'] }
        : { id: 'need', x: x(t) - 10, y: y(needAt(t)) - 8, anchor: 'end', lines: ['What the goal needs'] });
    }
    const own = besideLine(way.map((p) => ({ x: x(p.t), y: y(p.rating) })), left + 8, x(now) - 8, top + 4, goalAt?.y ?? null);
    if (own) names.push({ id: 'rating', ...own, lines: ['Your rating'] });
  }

  return {
    width, height, left, right, top, bottom, from, to, x, y, days,
    rating: way.length > 1 ? path(way) : '', today: x(now), forecast,
    need: needs ? path([{ t: now, rating: current }, { t: needEnd, rating: needAt(needEnd) }]) : null,
    goal: goalAt, grid, months, names,
  };
}

/**
 * A place for "Your rating" right above its line: where the line is the most level, so the name clearly belongs to it. A line
 * that began only a few days ago is too short to write on: then the name ends right before it.
 */
function besideLine(line: { x: number; y: number }[], min: number, max: number, ceiling: number, goalY: number | null): Pick<Name, 'x' | 'y' | 'anchor'> | null {
  const w = 74, h = 14;
  if (line.length < 2) return null;
  const at = (px: number) => {
    const i = Math.max(1, line.findIndex((p) => p.x >= px));
    const a = line[i - 1], b = line[i];
    return b.x === a.x ? b.y : a.y + ((px - a.x) / (b.x - a.x)) * (b.y - a.y);
  };
  let best: { x: number; y: number; bend: number } | null = null;
  const start = line[0].x;
  for (let px = Math.max(min, start); px + w <= max; px += 10) {
    const ys = [px - 4, px + w + 4, ...line.filter((p) => p.x > px - 4 && p.x < px + w + 4).map((p) => p.x)].map((v) => at(Math.min(Math.max(v, line[0].x), line[line.length - 1].x)));
    const topmost = Math.min(...ys), y = topmost - 9 - h / 2;
    if (y - h / 2 < ceiling || (goalY !== null && Math.abs(goalY - y) < h)) continue;
    const bend = Math.max(...ys) - topmost;
    if (!best || bend < best.bend - 2) best = { x: px, y, bend };
  }
  if (best) return { x: best.x, y: best.y, anchor: 'start' };
  return start - 10 - w >= min ? { x: start - 10, y: line[0].y, anchor: 'end' } : null;
}

/** What stands at one place of the picture: a day he played, or a day to come. */
export interface Spot {
  t: number; x: number;
  past: PlayDay | null;
  /** The numbers of the forecast that day; null without one. */
  likely: { about: number; low: number; high: number } | null;
  /** What the goal needs that day. */
  need: number | null;
}

export function spotAt(road: Road, p: RoadPicture, px: number): Spot | null {
  const t = p.from + ((Math.min(p.right, Math.max(p.left, px)) - p.left) / (p.right - p.left)) * (p.to - p.from);
  if (t <= road.now) {
    if (!p.days.length) return null;
    const day = p.days.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { t: day.t, x: p.x(day.t), past: day, likely: null, need: null };
  }
  const { goal, now } = road;
  const current = road.current ?? 0;
  const day = Math.min(p.to, now + Math.max(1, Math.round((t - now) / DAY)) * DAY);
  const needs = p.need !== null && !!goal && day <= goal.date;
  if (!road.fc.enough && !needs) return null;
  return {
    t: day, x: p.x(day), past: null,
    likely: road.fc.enough ? likelyAt(road, day) : null,
    need: needs ? Math.round((current + ((day - now) / (goal.date - now)) * (goal.rating - current)) / 5) * 5 : null,
  };
}

/** The next stop for the arrow keys: from one day he played to the next, and a week at a time into the future. */
export function nextSpot(road: Road, p: RoadPicture, from: Spot | null, dir: 1 | -1): Spot | null {
  const stops = p.days.map((d) => d.t);
  for (let t = road.now + 7 * DAY; t < p.to; t += 7 * DAY) stops.push(t);
  stops.push(p.to);
  const t = from?.t ?? road.now;
  const next = dir === 1 ? stops.find((s) => s > t + DAY / 2) : stops.filter((s) => s < t - DAY / 2).at(-1);
  return next === undefined ? from : spotAt(road, p, p.x(next));
}
