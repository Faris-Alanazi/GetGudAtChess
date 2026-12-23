// "How good is each part of my game?" on the Progress page: what he does well, what costs him the most, and everything else
// in one table, against the players he faced. In the table only the parts that stand out have a row of their own; the
// ordinary ones wait behind one row. Every number and every kind of mistake has one place; the details open on a click. The
// counting is eval/parts.ts, the words are eval/partWords.ts, this file only shows them.
import type { ReactNode } from 'react';
import { Loader2, SlidersHorizontal, ThumbsUp, TrendingDown } from 'lucide-react';
import type { GameAnalysis, LedgerEvent } from '../../contracts/types';
import { findEvent, focusGames, spotsWaiting } from '../../eval';
import { standsOut, type Cost, type PartChange, type PartNumber, type PartOfGame } from '../../eval/parts';
import { averageGame, changeLine, explain, nothingWell, often, quietRow, share, whatItDid } from '../../eval/partWords';
import { useOpponentSides } from '../../store/opponentSides';
import { SpotQuestion } from '../framework/SpotQuestion';
import { Badge, Card, ProgressBar } from '../kit';
import { noSpotsText } from './counting';
import { ExampleBoard, FoldList, FoldRow } from './parts';
import { useParts } from './useParts';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`);

/** The two numbers of a row: his, and the one of the players he faced. The same widths as the words above them. */
function Two({ n }: { n: PartNumber }) {
  return (
    <span className="flex shrink-0 items-center text-sm tabular">
      {n.state === 'work' && <Badge tone="warn">Needs work</Badge>}
      {n.state === 'well' && <Badge tone="good">Strong</Badge>}
      {n.few && <span className="text-xs text-muted">too few games</span>}
      <b className="w-12 text-right sm:w-16">{pct(n.you)}</b>
      <span className="w-12 text-right text-muted sm:w-16">{pct(n.they)}</span>
    </span>
  );
}

/** The words above the two numbers of every row below them. */
const Heads = () => (
  <span className="flex text-xs text-muted" aria-hidden><span className="w-12 text-right sm:w-16">You</span><span className="w-12 text-right sm:w-16">They</span></span>
);

function Heading({ icon: Icon, tone, right, children }: { icon?: typeof ThumbsUp; tone?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-end justify-between gap-3 px-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">{Icon && <Icon size={16} className={tone} aria-hidden />}{children}</h3>
      {right}
    </div>
  );
}

function Changed({ list }: { list: PartChange[] }) {
  return list.map((c) => (
    <span key={`${c.speed}${c.item.id}`} className={`block text-xs ${c.item.verdict === 'better' ? 'text-good' : 'text-warn'}`}>{changeLine(c)}</span>
  ));
}

interface Seen { recent: number; analyses: Record<string, GameAnalysis> }

/** What opens under a kind of mistake: how often it comes up, what it takes from him, and the costliest ones on a board. */
function Examples({ c, recent, analyses }: { c: Cost } & Seen) {
  const evs = c.leak.exampleEventIds.map((id) => findEvent(analyses, id)).filter((e): e is LedgerEvent => !!e);
  return (
    <>
      <p className="mb-2 text-sm text-muted">{often(c, recent)}</p>
      {evs.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{evs.map((ev) => <ExampleBoard key={ev.id} ev={ev} />)}</div>}
    </>
  );
}

/** The kinds of mistake of one part, and what each takes. Only a kind with a pattern has something to see on a board. */
function Mistakes({ list, ...seen }: { list: Cost[] } & Seen) {
  const cost = (c: Cost) => (
    <span className="flex shrink-0 items-center gap-3 text-sm tabular">
      {c.leak.info.named && <SpotQuestion spot={c.leak.spot} className="hidden sm:flex" />}
      <b className="w-16 text-right">{share(c)}</b>
    </span>
  );
  const patterns = list.filter((c) => c.leak.info.named), others = list.filter((c) => !c.leak.info.named);
  return (
    <div>
      <p className="flex justify-between gap-3 pb-1 text-xs text-muted"><span>What goes wrong here</span><span className="text-right">Of all you lose</span></p>
      {patterns.length > 0 && (
        <FoldList>
          {patterns.map((c) => (
            <FoldRow key={c.leak.spot} title={<span className="text-sm">{c.leak.info.name}</span>} sub={c.changes.length > 0 && <Changed list={c.changes} />} right={cost(c)}>
              <Examples c={c} {...seen} />
            </FoldRow>
          ))}
        </FoldList>
      )}
      {others.map((c) => (
        <p key={c.leak.spot} className={`flex items-center justify-between gap-3 border-line/50 py-1.5 ${patterns.length ? 'px-3' : 'border-t'}`}>{c.leak.info.name}{cost(c)}</p>
      ))}
    </div>
  );
}

/** One part: its number, and on a click its other numbers and what goes wrong there. */
function PartRow({ p, flat, ...seen }: { p: PartOfGame; flat?: boolean } & Seen) {
  const more = explain(p.main.id);
  return (
    <FoldRow
      flat={flat}
      title={p.name}
      sub={<>{p.main.what}<Changed list={p.changes} /></>}
      // in "What you do well" the word stands above the whole list
      right={<Two n={flat ? p.main : { ...p.main, state: 'same' }} />}
    >
      {(more || p.more.length > 0 || p.mistakes.length > 0) && (
        <div className="space-y-3 pl-[30px] text-sm">
          {more && <p className="text-muted">{more}</p>}
          {p.more.length > 0 && (
            <ul className="divide-y divide-line/50">
              {p.more.map((n) => (
                <li key={n.id} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1">{n.what}{n.other !== null && <span className="text-muted"> (your other games: {pct(n.other)})</span>}</span>
                  <Two n={n} />
                </li>
              ))}
            </ul>
          )}
          {p.mistakes.length > 0 && <Mistakes list={p.mistakes} {...seen} />}
        </div>
      )}
    </FoldRow>
  );
}

/** The players he faced are worked out once, in the background: until then nothing is compared. */
function Comparing() {
  const p = useOpponentSides();
  return (
    <div className="mb-4 rounded-xl bg-raised/50 p-3 text-sm" role="status">
      <p className="flex items-center gap-2">
        <Loader2 size={15} className="animate-spin text-muted" aria-hidden />
        Comparing you with the players you face{p.total ? `: ${p.done} of ${p.total} games` : '…'}
      </p>
      {p.total > 0 && <div className="mt-2"><ProgressBar value={p.done} max={p.total} /></div>}
      <p className="mt-2 text-xs text-muted">This happens once, in the background. It takes about a minute.</p>
    </div>
  );
}

const TITLE = 'How good is each part of my game?';

export function PartsOfMyGame() {
  const counted = useParts();
  if (!counted) return <Card title={TITLE} icon={SlidersHorizontal}><p className="min-h-96 text-sm text-muted">Counting…</p></Card>;
  const { report: r, games, analyses } = counted;
  const recent = focusGames(games, analyses);
  const seen: Seen = { recent, analyses };
  const row = (p: PartOfGame) => <PartRow key={p.id} p={p} flat {...seen} />;
  // a row that hides one single row takes as much room as the row itself
  const ordinary = r.rest.filter((p) => !standsOut(p)), quiet = ordinary.length > 1 ? ordinary : [];
  const words = quietRow(quiet, r.well.length + r.rest.length, r.compared);
  return (
    <Card title={TITLE} icon={SlidersHorizontal}>
      <p className="-mt-1 mb-4 text-sm text-muted tabular">{averageGame(r.whole)}</p>
      {!r.compared && <Comparing />}
      <div className="grid gap-4 lg:grid-cols-2">
        <section>
          <Heading icon={ThumbsUp} tone="text-good" right={r.well.length > 0 && <Heads />}>What you do well</Heading>
          {r.well.length ? <FoldList>{r.well.map((p) => <PartRow key={p.id} p={p} {...seen} />)}</FoldList> : (
            <p className="px-3 text-sm text-muted">{r.compared ? nothingWell(r.rest) : 'You see it here once the comparison is done.'}</p>
          )}
        </section>
        <section>
          <Heading icon={TrendingDown} tone="text-warn">What costs you most</Heading>
          {r.costs.length ? (
            <FoldList>
              {r.costs.map((c) => (
                <FoldRow
                  key={c.leak.spot}
                  title={c.leak.info.name}
                  sub={<>{whatItDid(c, recent)}<Changed list={c.changes} /></>}
                  right={<SpotQuestion spot={c.leak.spot} className="shrink-0" />}
                >
                  <Examples c={c} {...seen} />
                </FoldRow>
              ))}
            </FoldList>
          ) : <p className="px-3 text-sm text-muted">{noSpotsText(spotsWaiting(games, analyses))}</p>}
        </section>
      </div>

      <div className="mt-5"><Heading right={<Heads />}>Everything else</Heading></div>
      <FoldList>
        {r.rest.filter((p) => !quiet.includes(p)).map(row)}
        {quiet.length > 0 && <FoldRow flat rows title={words.title} sub={words.sub}>{quiet.map(row)}</FoldRow>}
      </FoldList>
      <p className="mt-3 text-xs text-muted">
        They: the players you faced, in the same games. Needs work and Strong only stand where the gap is bigger than luck would make it. From {r.games} analysed blitz and rapid games, recent ones count more.
      </p>
    </Card>
  );
}
