// What the other side plays next, in Learn: the replies the course answers, the most played worldwide first, each with
// its share of the games; then, dashed, the ones many people play that the course does not answer (at most two), to
// try out. The numbers come with the app (course/worldFile.ts); his own games stand in when there are none.
import { WORLD_SOURCE } from '../../contracts/explorer';
import { fork } from '../../course/groups';
import { nameTag } from '../../course/names';
import { byCount, yourGames } from '../../course/stats';
import type { CourseNode } from '../../course/tree';
import { pctText, worldGames, worldReplies } from '../../course/world';
import { useWorld } from '../../explorer/useWorld';
import { compactCount } from '../explorer/WorldMoves';
import { cx } from '../kit';
import type { Ctx } from './ctx';
import { moveText } from './parts';

/** A reply outside the course gets a row when at least this share of the games went on with it. */
const MANY = 0.05;
const ROW = 'relative grid h-9 w-full grid-cols-[auto_1fr_auto] items-center gap-2 overflow-hidden rounded-lg border px-2.5 text-left';

export function Replies({ ctx, node, fen, ply, onPlay, onPoint }: {
  ctx: Ctx;
  /** The course's place for the position on the board, the position, and the number of the move to come. */
  node: CourseNode;
  fen: string;
  ply: number;
  onPlay: (san: string) => void;
  /** The reply he points at in the list (null: none any more). */
  onPoint: (san: string | null) => void;
}) {
  const { names, lineId, order, stats } = ctx;
  const { answer, loading } = useWorld(fen);
  const w = answer?.status === 'ok' && answer.games > 0 ? answer : null;
  const his = yourGames(stats);
  const world = w ? worldReplies(w, order(node)) : null;
  const kids = world ? world.kids : loading ? order(node) : byCount(his, node);
  const n = w ? w.games : loading ? 0 : his.gamesAt(node);
  const count = (c: CourseNode) => (w ? worldGames(w, c) : n ? his.timesPlayed(c) : 0);
  const gaps = w && world ? world.others.filter((m) => m.games >= w.games * MANY).slice(0, 2) : [];
  const rest = n - kids.reduce((s, c) => s + count(c), 0) - gaps.reduce((s, m) => s + m.games, 0);
  const point = (san: string) => ({
    onMouseEnter: () => onPoint(san), onMouseLeave: () => onPoint(null), onFocus: () => onPoint(san), onBlur: () => onPoint(null),
  });
  return (
    <div data-replies>
      <p className="mb-1 flex items-baseline justify-between text-[13px] text-muted">
        <span>Their replies</span>
        {w ? <span data-source="world" title={WORLD_SOURCE}>worldwide · {compactCount(w.games)} games</span>
          : !loading && <span data-source="yours">{his.label(n)}</span>}
      </p>
      <div className="space-y-1">
        {kids.map((c) => {
          const k = count(c);
          return (
            <button key={c.san} type="button" onClick={() => onPlay(c.san)} {...point(c.san)}
              className={cx(ROW, c.lineIds.includes(lineId) ? 'border-accent/60' : 'border-line/60 hover:bg-raised')}>
              {n > 0 && <span className="absolute inset-y-0 left-0 bg-accent/12" style={{ width: `${(100 * k) / n}%` }} aria-hidden />}
              <span className="relative whitespace-nowrap">
                <b className="text-[15px]">{moveText(ply, c.san)}</b>
                {c.also.length > 0 && <span className="ml-1 text-xs text-muted">or {c.also.join(', ')}</span>}
              </span>
              <span className="relative truncate text-[13px] text-muted">{names ? nameTag(names.get(fork(c)), names.get(node)) : ''}</span>
              <span className="relative text-[13px] tabular-nums text-ink/80">{!n ? '' : w ? `${pctText(k, n)}%` : k}</span>
            </button>
          );
        })}
        {gaps.map((m) => (
          <button key={m.uci} type="button" onClick={() => onPlay(m.san)} {...point(m.san)} data-gap title="Not in the course: play it to see the engine's answer"
            className={cx(ROW, 'border-dashed border-line hover:bg-raised')}>
            <span className="absolute inset-y-0 left-0 bg-ink/[0.06]" style={{ width: `${(100 * m.games) / n}%` }} aria-hidden />
            <b className="relative whitespace-nowrap text-[15px] text-ink/80">{moveText(ply, m.san)}</b>
            <span className="relative truncate text-[13px] text-muted">not in the course</span>
            <span className="relative text-[13px] tabular-nums text-ink/80">{pctText(m.games, n)}%</span>
          </button>
        ))}
      </div>
      {n > 0 && rest > 0 && <p className="mt-1 text-xs text-muted" data-others>Other moves: {w ? `${pctText(rest, n)}%` : rest}</p>}
    </div>
  );
}
