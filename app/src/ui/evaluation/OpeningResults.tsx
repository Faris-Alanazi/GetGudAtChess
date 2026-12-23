// "Which openings work for me?", the tab "Opening results" of Progress: his openings with White and with Black, the points they
// bring and how he stands after move 12. The counting and the words are eval/openingReport.ts; this file only shows them.
import { useMemo, type ReactNode } from 'react';
import { ListTree } from 'lucide-react';
import type { Book } from '../../core/openings';
import { openingsTable } from '../../eval';
import { OPENING_MIN, openingHeadline, openingReport, openingWords, type OpeningResult, type OpeningSide } from '../../eval/openingReport';
import { useApp } from '../../store/useApp';
import { SideDot } from '../games/GamesList';
import { Badge, Card } from '../kit';
import { FoldList, FoldRow, SpeedSwitch, useSpeed } from './parts';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`);
const POINTS = 'w-12 text-right sm:w-14', AFTER = 'w-16 text-right sm:w-24';

function Row({ r, name }: { r: OpeningResult; name?: ReactNode }) {
  return (
    <FoldRow
      title={name ?? r.family}
      sub={<span className="tabular">{openingWords(r)}</span>}
      right={(
        <span className="flex shrink-0 items-center text-sm tabular">
          {r.verdict && <Badge tone={r.verdict === 'strong' ? 'good' : 'warn'}>{r.verdict === 'strong' ? 'Strong' : 'Needs work'}</Badge>}
          <b className={POINTS}>{pct(r.points)}</b>
          <span className={`${AFTER} text-muted`}>{pct(r.winAtMove12)}</span>
        </span>
      )}
    />
  );
}

function Side({ s }: { s: OpeningSide }) {
  return (
    <section>
      <div className="mb-1.5 flex items-end justify-between gap-3 px-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><SideDot color={s.color} />With {s.color === 'white' ? 'White' : 'Black'}</h3>
        <span className="flex text-xs text-muted" aria-hidden><span className={POINTS}>Points</span><span className={AFTER}>After move 12</span></span>
      </div>
      <FoldList>
        <div className="bg-raised/40"><Row r={s.all} /></div>
        {s.main.map((r) => <Row key={r.family} r={r} />)}
        {s.more.length > 0 && (
          <FoldRow rows title={`${s.more.length} more`} sub={`Fewer than ${OPENING_MIN} games each`}>{s.more.map((r) => <Row key={r.family} r={r} />)}</FoldRow>
        )}
      </FoldList>
    </section>
  );
}

export function OpeningResults({ book }: { book: Book | null }) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const [speed, setSpeed] = useSpeed();
  const r = useMemo(() => openingReport(openingsTable(games, analyses, speed, book)), [games, analyses, speed, book]);
  const word = speed === 'all' ? 'blitz and rapid' : speed;
  const main = r.sides.flatMap((s) => s.main), clear = main.some((x) => x.verdict);
  // with too few games in every opening the headline says so already
  const luck = !clear && main.some((x) => x.games >= OPENING_MIN);
  return (
    <Card title="Which openings work for me?" icon={ListTree} action={<SpeedSwitch value={speed} onChange={setSpeed} />}>
      {!r.games ? <p className="text-sm text-muted">No {word} games yet.</p> : (
        <>
          <p className="text-lg font-semibold">{openingHeadline(r)}</p>
          <p className="mb-4 text-sm text-muted tabular">
            {r.games} {word} game{r.games === 1 ? '' : 's'}.{luck && ' No opening clearly brings more or fewer points than the others: with so few games each, the gaps can still be luck.'}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">{r.sides.map((s) => <Side key={s.color} s={s} />)}</div>
          <p className="mt-3 text-xs text-muted">
            Points: a win counts 1, a draw a half. After move 12: your winning chance there on average, 50% is equal. Every game counts the same here.
            {clear && ' Strong and Needs work only stand where luck would hardly make the gap to your other openings.'}
          </p>
        </>
      )}
    </Card>
  );
}
