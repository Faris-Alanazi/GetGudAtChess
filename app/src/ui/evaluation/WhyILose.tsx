// "Why do I lose?" on the Progress page: one headline, the four reasons with how often each came up (each opens its games),
// what kind of move decided them and when, and the games he gave up too early. The counting is eval/lossReport.ts, the
// words are eval/lossWords.ts; this file only shows them.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CircleHelp } from 'lucide-react';
import type { Phase } from '../../contracts/types';
import {
  KIND_HELP, KIND_NAME, LOSS_HELP, LOSS_MIN, LOSS_NAME, SPOTS, gaveUpLine, isSpotId, lossHeadline, lossLine, lossPly, lossReport, monthsBack,
  type LostGame,
} from '../../eval';
import { useApp } from '../../store/useApp';
import { SideDot, formatDate } from '../games/GamesList';
import { Button, Card, Segmented } from '../kit';
import { firstRows } from './fold';
import { FoldList, FoldRow } from './parts';

const PHASE_NAME: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middle game', endgame: 'Endgame' };
const FIRST = 5;

/** A press anywhere on a line opens the game at that move. `gaveUp`: the list is about how these games ended, not about the move that decided them. */
function LostGames({ list, gaveUp }: { list: LostGame[]; gaveUp?: boolean }) {
  const [all, setAll] = useState(false);
  const few = firstRows(list.length, FIRST);
  return (
    <>
      <ul className="divide-y divide-line/50">
        {(all ? list : list.slice(0, few)).map((x) => {
          const { game, why } = x;
          const ply = gaveUp ? game.plyCount : lossPly(why, game.plyCount);
          const spot = ply === game.plyCount ? undefined : (why.decider ?? why.move)?.spot;
          return (
            <li key={game.id} className="py-0.5">
              <Link
                to={`/games/${encodeURIComponent(game.id)}?ply=${ply}`}
                title={ply === game.plyCount ? 'Open the game at its end' : 'Open the game at this move'}
                className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-raised/60"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-xs text-muted tabular">
                    <SideDot color={game.playerColor} />
                    {formatDate(game.playedAt)} · {game.playerColor === 'white' ? 'White' : 'Black'} · {game.speed === 'rapid' ? 'Rapid' : 'Blitz'}
                  </span>
                  <span className="block text-sm tabular">
                    {gaveUp ? gaveUpLine(why) : lossLine(why)}
                    {spot && isSpotId(spot) && SPOTS[spot].named && <span className="text-muted">. {SPOTS[spot].name}</span>}
                  </span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-muted group-hover:text-ink" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      {list.length > few && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</Button>
      )}
    </>
  );
}

/** How often, as a bar, a share and a number of games. Too few losses: only the number, a share would sound like a pattern. */
function Share({ n, share, first, known }: { n: number; share: number; first: boolean; known: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-3 text-sm tabular">
      {known && (
        <span aria-hidden className="hidden h-2 w-32 overflow-hidden rounded-full bg-raised sm:block">
          <span className={`block h-full rounded-full ${first ? 'bg-accent' : 'bg-muted/60'}`} style={{ width: `${share}%` }} />
        </span>
      )}
      {known && <b className="w-9 text-right">{Math.round(share)}%</b>}
      <span className="w-16 text-right text-muted">{n} game{n === 1 ? '' : 's'}</span>
    </span>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-sm">
      <span className="w-44 text-muted">{name}</span>
      {children}
    </div>
  );
}

type Period = '3m' | 'all';

export function WhyILose({ now }: { now: number }) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const [period, setPeriod] = useState<Period>('3m');
  const r = useMemo(
    () => lossReport(games, analyses, { speed: 'all', from: period === '3m' ? monthsBack(now, 3) : undefined }),
    [games, analyses, period, now],
  );
  const known = r.lost.length >= LOSS_MIN;
  return (
    <Card
      title="Why do I lose?"
      icon={CircleHelp}
      action={(
        <Segmented<Period>
          label="Which games"
          value={period}
          onChange={setPeriod}
          options={[{ value: '3m', label: '3 months' }, { value: 'all', label: 'All' }]}
        />
      )}
    >
      <p className="text-lg font-semibold">{lossHeadline(r)}</p>
      <p className="mb-3 text-sm text-muted tabular">
        {/* with too few of them the headline has the number */}
        {known && <>{r.lost.length} lost blitz or rapid games{period === '3m' ? ' in the last 3 months' : ''}. </>}
        {r.unread > 0 && <><Link to="/analyse" className="text-accent hover:underline">{r.unread} more</Link> {r.unread === 1 ? 'is' : 'are'} not analysed yet.</>}
      </p>
      {r.lost.length > 0 && (
        <FoldList>
          {r.groups.map((g, i) => g.games.length > 0 && (
            <FoldRow key={g.how} title={LOSS_NAME[g.how]} right={<Share n={g.games.length} share={g.share} first={i === 0} known={known} />}>
              <p className="mb-1 text-sm text-muted">{LOSS_HELP[g.how]}{g.how === 'slide' && ' Each line shows the biggest step on the way down.'}</p>
              <LostGames list={g.games} />
            </FoldRow>
          ))}
          {r.gaveUp.length > 0 && (
            <FoldRow
              title={r.gaveUp.length === 1 ? 'You gave up a game that was not lost' : 'You gave up games that were not lost'}
              right={<Share n={r.gaveUp.length} share={0} first={false} known={false} />}
            >
              <p className="mb-1 text-sm text-muted">You resigned with a winning chance of 30% or more. These games are counted above too.</p>
              <LostGames list={r.gaveUp} gaveUp />
            </FoldRow>
          )}
        </FoldList>
      )}
      {known && r.decided.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <Row name="The move that decided it">
            {r.kinds.map((k) => <span key={k.kind} className="tabular" title={KIND_HELP[k.kind]}>{KIND_NAME[k.kind]} <b>{Math.round(k.share)}%</b></span>)}
          </Row>
          <Row name="When it was played">
            {r.phases.map((p) => <span key={p.phase} className="tabular">{PHASE_NAME[p.phase]} <b>{Math.round(p.share)}%</b></span>)}
          </Row>
          {r.kinds[0] && <p className="pt-1 text-xs text-muted">{KIND_HELP[r.kinds[0].kind]} From the {r.decided.length} games one move decided.</p>}
        </div>
      )}
    </Card>
  );
}
