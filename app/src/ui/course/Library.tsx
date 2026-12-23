// The openings' first page (/train/openings): his own openings with the one thing to do next in each, his map (what he
// really meets, MapCard.tsx), and the library by colour. An opening is here as soon as its file is in the course.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { WORLD_SOURCE } from '../../contracts/explorer';
import { OPENINGS } from '../../course/lines';
import type { Known } from '../../course/map';
import { begun, nextStep, shelf, shelfName, topOf } from '../../course/shelf';
import { useCourse } from '../../course/store';
import { lineState } from '../../course/trainer';
import { treeOf } from '../../course/tree';
import type { OpeningDef, OpeningStyle } from '../../course/types';
import { linesInOrder } from '../../course/walk';
import { scoreOf, shipAllWorlds, worldFirst } from '../../course/worldFile';
import { useKnownWorld } from '../../explorer/useWorld';
import { compactCount } from '../explorer/WorldMoves';
import { Badge, Button, Page, ProgressBar } from '../kit';
import { MapCard } from './MapCard';
import { MiniBoard, fenAfter } from './parts';
import { pct, sideName, stepWords } from './words';

const STYLE_NAME: Record<OpeningStyle, string> = { attacking: 'Attacking', solid: 'Solid', flexible: 'Flexible' };
const CARD = 'rounded-[16px] border border-line/70 bg-surface';
const pageOf = (o: OpeningDef) => `/train/openings/${o.id}`;

export function Library() {
  const progress = useCourse((s) => s.progress);
  const now = useMemo(() => Date.now(), []);
  const mine = useMemo(() => shelf(OPENINGS, progress), [progress]);
  // the worldwide numbers: small under every card, and they decide which line comes next
  const [shipped, setShipped] = useState(false);
  useEffect(() => {
    let on = true;
    void shipAllWorlds().then(() => on && setShipped(true));
    return () => { on = false; };
  }, []);
  const learnedOf = (o: OpeningDef) => o.lines.filter((l) => /learned|due/.test(lineState(progress[l.id], now))).length;
  const know = (o: OpeningDef): Known => (learnedOf(o) === o.lines.length ? 'all' : o.main || begun(o, progress) ? 'some' : 'none');
  const steps = useMemo(
    () => mine.map((o) => nextStep(o, linesInOrder(treeOf(o), (n) => worldFirst(n)), progress, now)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mine, progress, now, shipped],
  );
  const top = topOf(steps);
  return (
    <Page title="Openings" subtitle="Learn the first moves by heart." back={{ to: '/', label: 'Train' }}>
      <Part name={shelfName(mine, progress)}>
        <div className="grid gap-3 lg:grid-cols-2" data-shelf>
          {mine.map((o, i) => (
            <ShelfCard key={o.id} o={o} learned={learnedOf(o)} words={stepWords(o, steps[i], begun(o, progress))} gold={i === top} />
          ))}
        </div>
      </Part>
      <MapCard know={know} learnedOf={learnedOf} now={now} />
      {(['white', 'black'] as const).map((side) => (
        <Part key={side} name={`All openings with ${sideName(side)}`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-library={side}>
            {OPENINGS.filter((o) => o.side === side).map((o) => <LibraryCard key={o.id} o={o} learned={know(o) === 'none' ? null : learnedOf(o)} />)}
          </div>
        </Part>
      ))}
    </Page>
  );
}

const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-2 text-base font-semibold">{name}</h2>
    {children}
  </section>
);

/** One of his: how far he is, and what to do now. */
function ShelfCard({ o, learned, words, gold }: { o: OpeningDef; learned: number; words: { text: string; button: string; to: string }; gold: boolean }) {
  const go = useNavigate();
  return (
    <div className={`${CARD} flex gap-4 p-3`} data-opening={o.id}>
      <Link to={pageOf(o)} className="w-32 shrink-0 self-center sm:w-36" tabIndex={-1} aria-hidden><Picture o={o} /></Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={pageOf(o)} className="text-lg font-semibold hover:underline">{o.title}</Link>
          <span className="text-sm text-muted">with {sideName(o.side)}</span>
        </div>
        <p className="mt-0.5 text-sm text-muted">{o.idea}</p>
        <div className="mt-auto pt-3">
          <ProgressBar value={learned} max={o.lines.length} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">
              {learned} of {o.lines.length} learned
              <span className="block text-muted" data-next>{words.text}</span>
            </span>
            <Button size="sm" variant={gold ? 'primary' : 'secondary'} onClick={() => go(words.to)}>{words.button}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LibraryCard({ o, learned }: { o: OpeningDef; learned: number | null }) {
  const fen = useMemo(() => fenAfter(o.reached), [o]);
  const w = useKnownWorld(fen);
  const score = w && scoreOf(w, o.side);
  return (
    <Link to={pageOf(o)} className={`${CARD} flex gap-3 p-3 transition-colors hover:bg-raised`} data-opening={o.id}>
      <span className="w-24 shrink-0"><Picture o={o} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{o.title}</span>
          <Badge>{STYLE_NAME[o.style]}</Badge>
        </span>
        <span className="mt-1 text-[13px] leading-snug text-muted">{o.idea}</span>
        <span className="mt-auto pt-1.5 text-xs text-muted tabular">
          <span className={learned === null ? '' : 'text-ink'}>{learned === null ? `${o.lines.length} lines` : `${learned} of ${o.lines.length} learned`}</span>
          {w && w.games > 0 && score !== null && <span title={`Worldwide: ${WORLD_SOURCE}`}> · {compactCount(w.games)} games, {sideName(o.side)} scores {pct(score)}</span>}
        </span>
      </span>
    </Link>
  );
}

const Picture = ({ o }: { o: OpeningDef }) => (
  <span className="pointer-events-none block"><MiniBoard sans={o.picture ?? o.reached} side={o.side} /></span>
);
