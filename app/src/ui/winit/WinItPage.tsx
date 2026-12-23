// Win it (/train/win): his own games that were won and got away, played on from the turn where the win was still there, and
// "Finish the job": the basic mates and the stalemates he gave. The list stands here, one game on the board in WinGame.tsx.
//   /train/win               the list
//   /train/win?game=<id>     that game at once (My games and Progress link here); a calm line when there is no win to play on from
//   /train/win?mate=rook     a basic mate, from a new position each time
//   /train/win?day=1         the part of today's 30 minutes: the one to play now, at once
import { useLayoutEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Crown, Loader2, Trophy } from 'lucide-react';
import type { GameRecord } from '../../contracts/types';
import { evenLevel } from '../../eval';
import { useApp } from '../../store/useApp';
import { bestOf, listOf, mateStart, MATES, nextTask, spotOf, WINIT, type Listed, type Mate, type WinTask } from '../../trainer/winit';
import { useWins } from '../../trainer/wins';
import { Board } from '../board/Board';
import { Badge, Button, Card, EmptyState, Page, Tile } from '../kit';
import { useOpponentsLoss } from '../play/useOpponentsLoss';
import { isDayLink, useTrainClock } from '../train/day';
import { WinGame } from './WinGame';
import { bestWords, gameWords, missingWords, nameOf, rowWords, stateWords, taskWords, waitingWords } from './words';

/** Games shown at first, and how many more each time. */
const SHOWN = 6;
const MORE = 12;
const toGame = (task: WinTask) => ({ game: task.gameId! });

export default function WinItPage() {
  const [params, setParams] = useSearchParams();
  const wins = useWins();
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  /** Raised for every new try, so the board starts afresh. */
  const [round, setRound] = useState(0);
  const go = (to: Record<string, string>) => { setRound((r) => r + 1); setParams(to); };

  const gameId = params.get('game');
  const mate = MATES.find((m) => m === params.get('mate')) ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new position for every try
  const drill = useMemo<WinTask | null>(() => (mate ? { id: `mate:${mate}`, kind: 'mate', mate, fen: mateStart(mate, Math.random), color: 'white' } : null), [mate, round]);
  const task = drill ?? wins.tasks.find((t) => t.gameId === gameId) ?? null;
  // the minutes on the board count for today's 30, whoever chose the game
  useTrainClock(task ? 'win' : null);

  // a part of the day begins with a game at once; the address names it from then on, so a reload finds the same one
  const choose = isDayLink(params.toString()) && !gameId && !mate && !wins.loading;
  const chosen = choose ? nextTask(wins.tasks.filter((t) => t.kind === 'game'), wins.results, Date.now()) ?? nextTask(wins.tasks, wins.results, Date.now()) : null;
  const chosenGame = chosen?.gameId;
  useLayoutEffect(() => {
    if (chosenGame) setParams({ day: '1', game: chosenGame }, { replace: true });
  }, [chosenGame, setParams]);
  if (choose && !chosen) return <Navigate to="/" replace />;

  if (wins.loading || chosen) {
    return <Page title="Win it"><p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden /> Loading…</p></Page>;
  }
  if (task) {
    const others = wins.tasks.filter((t) => t.id !== task.id && t.kind === task.kind);
    const then = task.kind === 'mate' ? task : nextTask(others, wins.results, Date.now());
    return (
      <WinGame
        key={`${task.id}:${round}`}
        task={task}
        game={task.gameId ? byId.get(task.gameId) : undefined}
        best={bestOf(task.id, wins.results)}
        save={wins.save}
        next={task.kind === 'mate' ? { label: 'Once more', onClick: () => go({ mate: task.mate! }) }
          : then ? { label: 'Next one', onClick: () => go(toGame(then)) } : { label: 'Back to the list', onClick: () => go({}) }}
        onAgain={() => setRound((r) => r + 1)}
      />
    );
  }

  // a link to a game that is not in the list: why
  let note: string | null = null;
  if (gameId) {
    const g = byId.get(gameId);
    const spot = g && analyses[g.id]?.moves?.length ? spotOf(g, analyses[g.id]) : null;
    const check = wins.checks.find((c) => c.id === gameId);
    note = missingWords(!spot ? 'none' : check && check.ply === spot.ply && check.win < WINIT.sure ? 'unclear' : 'waiting');
  }
  return <WinList wins={wins} byId={byId} note={note} go={go} />;
}

function WinList({ wins, byId, note, go }: { wins: ReturnType<typeof useWins>; byId: Map<string, GameRecord>; note: string | null; go: (to: Record<string, string>) => void }) {
  const [shown, setShown] = useState(SHOWN);
  const [won, setWon] = useState(false);
  const now = Date.now();
  const own = listOf(wins.tasks.filter((t) => t.kind === 'game'), wins.results, now);
  const stale = listOf(wins.tasks.filter((t) => t.kind === 'stalemate'), wins.results, now);
  const top = own.list[0]?.state.open ? own.list[0].task : null;
  const rest = top ? own.list.slice(1) : own.list;
  const resting = [...own.resting, ...stale.resting];
  const tile = ({ task, state }: Listed) => {
    const sign = stateWords(state.last);
    const g = byId.get(task.gameId!);
    return (
      <Tile key={task.id} icon={Trophy} title={g ? `Against ${gameWords(g).against}` : 'One of your games'} onClick={() => go(toGame(task))}
        status={rowWords(task, g)}
        right={sign && <Badge tone={sign.tone}>{sign.text}</Badge>} />
    );
  };
  return (
    <Page title="Win it" subtitle="Play on where a win got away." back={{ to: '/', label: 'Train' }}>
      {note && <Card className="border-warn/40"><p className="text-sm" data-note>{note}</p></Card>}
      {top ? <TopCard task={top} game={byId.get(top.gameId!)} onStart={() => go(toGame(top))} /> : (
        <EmptyState icon={Trophy} title={wins.waiting ? 'The engine is looking at your games' : 'Nothing got away here'}
          text={wins.waiting ? 'It looks a second time at every won game that got away. The first ones are ready in a few minutes.' : 'Games you were clearly winning and did not win come here by themselves.'} />
      )}
      {rest.length > 0 && (
        <Card title="Your other wins that got away" action={<span className="text-sm text-muted tabular">{rest.length}</span>}>
          <div className="grid gap-3 sm:grid-cols-2" data-games>{rest.slice(0, shown).map(tile)}</div>
          {rest.length > shown && <Button className="mt-3" onClick={() => setShown(shown + MORE)}>Show more</Button>}
          {wins.waiting > 0 && <p className="mt-3 text-sm text-muted">{waitingWords(wins.waiting)}</p>}
        </Card>
      )}
      <Card title="Finish the job">
        <div className="grid gap-3 sm:grid-cols-3" data-mates>
          {MATES.map((m: Mate) => {
            const best = bestOf(`mate:${m}`, wins.results);
            return <Tile key={m} icon={Crown} title={`Checkmate with ${nameOf(m)}`} onClick={() => go({ mate: m })} status={bestWords(best)} />;
          })}
        </div>
        {stale.list.length > 0 && (
          <>
            <p className="mb-2 mt-4 text-sm text-muted">In these games you gave stalemate while you were winning. Checkmate instead.</p>
            <div className="grid gap-3 sm:grid-cols-2" data-stalemates>{stale.list.map(tile)}</div>
          </>
        )}
      </Card>
      {resting.length > 0 && (
        <Card title="Won" action={<Button size="sm" onClick={() => setWon(!won)} aria-expanded={won}>{won ? 'Hide' : 'Show'}</Button>}>
          <p className="text-sm text-muted">{resting.length === 1 ? 'One game rests' : `${resting.length} games rest`}. A won game comes back after a month.</p>
          {won && <div className="mt-3 grid gap-3 sm:grid-cols-2">{resting.map(tile)}</div>}
        </Card>
      )}
      {wins.error && <p className="text-sm text-bad">{wins.error}</p>}
    </Page>
  );
}

/** The one to play now, with its position. */
function TopCard({ task, game, onStart }: { task: WinTask; game?: GameRecord; onStart: () => void }) {
  const words = taskWords(task, game);
  const even = evenLevel(useOpponentsLoss());
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4" data-top>
        <div className="w-44 shrink-0"><Board picture fen={task.fen} orientation={task.color} movable="none" /></div>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold">{words.title}</h2>
          <p className="mt-1 text-sm text-muted">{words.from}</p>
          <p className="mt-1 text-sm text-muted">You play {task.color === 'white' ? 'White' : 'Black'} from move {task.moveNumber} on.{even && ' The bot plays about as well as the people you meet.'}</p>
          <Button variant="primary" icon={Trophy} className="mt-4" onClick={onStart}>Play on</Button>
        </div>
      </div>
    </Card>
  );
}
