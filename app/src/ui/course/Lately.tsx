// "In your last games": where he leaves this opening himself, what he played there and what the course plays, with the
// way to that position (course/inGame.ts). It says so too when he never left it first. Nothing without games.
import { useMemo } from 'react';
import { choicesTo } from '../../course/groups';
import { departures } from '../../course/inGame';
import type { CourseNode } from '../../course/tree';
import type { OpeningDef } from '../../course/types';
import { useApp } from '../../store/useApp';
import { moveText, movesText } from './parts';
import { lastGames } from './words';

/** So few games are no news when nothing went wrong in them. */
const SOME = 5;

/** The replies that lead there ("2.Nf3 3.Nc3"): the last move alone may stand in several lines. */
const way = (n: CourseNode): string => movesText(choicesTo(n)) || moveText(n.ply, n.san);

export function Lately({ opening, onShow }: { opening: OpeningDef; onShow: (n: CourseNode) => void }) {
  const games = useApp((s) => s.games);
  const { games: n, left } = useMemo(() => departures(games, opening), [games, opening]);
  const top = left[0];
  if (!top && n < SOME) return null;
  return (
    <div className="mt-2.5 text-[13px] leading-snug text-muted" data-lately>
      {!top ? <p>{lastGames(n)} you never left the course first.</p> : (
        <p>
          {lastGames(n)} you left the course {top.games > 1 && `${top.games} times `}after <b className="text-ink">{way(top.node)}</b>.
          {' '}You played <b className="text-ink">{moveText(top.course.ply, top.played[0].san)}</b>, the course plays <b className="text-ink">{moveText(top.course.ply, top.course.san)}</b>.
          {' '}<button type="button" className="font-semibold text-accent hover:underline" onClick={() => onShow(top.node)}>Show me</button>
        </p>
      )}
    </div>
  );
}
