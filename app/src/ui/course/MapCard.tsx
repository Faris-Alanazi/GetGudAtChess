// "What people play against you": what he really meets at the board, how he scores there and what he has against it,
// and on top the opening that would help him most now (course/map.ts). Two short tables: with White, what Black answers
// to his first move; with Black, what White opens with. The bar behind a row is how often he meets that move.
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Map as MapIcon } from 'lucide-react';
import { OPENINGS } from '../../course/lines';
import { FEW, answerTo, openingMap, pickOpening, type Known, type MapRow, type OpeningMap } from '../../course/map';
import { openingInWords, shortName } from '../../course/names';
import type { OpeningDef } from '../../course/types';
import { useBook } from '../../store/book';
import { useApp } from '../../store/useApp';
import { Button, Card, cx } from '../kit';
import { adviceWords, metText, pct, sideName } from './words';

const TITLE = 'What people play against you';
/** His score there is clearly below his usual one: this many points of 100. */
const BELOW = 0.05;
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem] items-baseline gap-2 px-2.5';

export function MapCard({ know, learnedOf, now }: { know: (o: OpeningDef) => Known; learnedOf: (o: OpeningDef) => number; now: number }) {
  const games = useApp((s) => s.games);
  const maps = useMemo(() => (['white', 'black'] as const).map((side) => openingMap(games, side, OPENINGS, now)), [games, now]);
  const go = useNavigate();
  if (!maps.some((m) => m.games)) {
    return (
      <Card title={TITLE} icon={MapIcon}>
        <p className="text-sm text-muted">Once your games are in, you see here what people really play against you, and which opening would help you most.</p>
      </Card>
    );
  }
  const pick = pickOpening(maps, know);
  return (
    <Card title={TITLE} icon={MapIcon} action={<span className="text-xs text-muted">{maps.some((m) => m.recent) ? 'Your last 12 months' : 'All your games'}</span>}>
      {pick && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2" data-pick={pick.opening.id}>
          <p className="min-w-0 flex-1 basis-80 text-[15px]">
            <b>{pick.known === 'some' ? `Go on learning ${openingInWords(pick.opening.title)}.` : `Learn ${openingInWords(pick.opening.title)} next.`}</b> {adviceWords(pick)}
          </p>
          <Button size="sm" onClick={() => go(`/train/openings/${pick.opening.id}`)}>Open it</Button>
        </div>
      )}
      <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2">
        {maps.map((m) => <Side key={m.side} map={m} know={know} learnedOf={learnedOf} lit={pick?.side === m.side ? pick.san : null} />)}
      </div>
    </Card>
  );
}

/** `lit`: the move the advice on top is about. */
function Side({ map, know, learnedOf, lit }: { map: OpeningMap; know: (o: OpeningDef) => Known; learnedOf: (o: OpeningDef) => number; lit: string | null }) {
  const book = useBook();
  const { side, first } = map;
  const low = (r: { games: number; score: number | null }) => r.games >= FEW && r.score !== null && map.score !== null && r.score <= map.score - BELOW;
  const row = (r: MapRow) => {
    const a = answerTo(r, know);
    return (
      <li key={r.san} data-met={r.san}>
        <Row to={a ? `/train/openings/${a.opening.id}` : undefined} share={r.share} games={r.games} score={r.score} low={low(r)}
          name={<><b className="text-[15px]">{metText(side, r.san)}</b> <span className="text-[13px] text-muted">{book && shortName(book, first ? [first, r.san] : [r.san])}</span></>}>
          {!a ? null : a.known === 'none'
            ? <><span className="text-muted">None yet: learn</span> <span className={r.san === lit ? 'text-accent' : ''}>{openingInWords(a.opening.title)}</span></>
            : <>{a.opening.title} <span className="text-muted">{learnedOf(a.opening)} of {a.opening.lines.length} learned</span></>}
        </Row>
      </li>
    );
  };
  return (
    <div data-map={side}>
      <div className={cx(COLUMNS, 'mb-1.5 text-xs text-muted')}>
        <span>
          <span className="block text-sm text-ink">{side === 'white' ? `With White, after your 1.${first}` : 'With Black'}</span>
          {map.games} {map.games === 1 ? 'game' : 'games'}{map.score !== null && `, you score ${pct(map.score)}`}
        </span>
        <span className="text-right">met</span>
        <span className="text-right" title="A win counts as one, a draw as half">score</span>
      </div>
      <ul className="space-y-1">
        {map.rows.map(row)}
        {map.others && (
          <li>
            <Row share={map.others.share} games={map.others.games} score={map.others.score}
              name={<span className="text-[13px] text-muted">Others: {map.others.sans.slice(0, 4).join(', ')}</span>} />
          </li>
        )}
      </ul>
    </div>
  );
}

function Row({ to, share, games, score, low, name, children }: {
  to?: string; share: number; games: number; score: number | null; low?: boolean; name: React.ReactNode; children?: React.ReactNode;
}) {
  const cls = 'relative block overflow-hidden rounded-lg border border-line/60 py-1.5';
  const body = (
    <>
      <span className="absolute inset-y-0 left-0 bg-accent/10" style={{ width: pct(share) }} aria-hidden />
      <span className={cx(COLUMNS, 'relative')}>
        <span className="truncate">{name}</span>
        <span className="text-right text-sm tabular">{games ? pct(share) : 'never'}</span>
        <span className={cx('text-right text-sm tabular', low ? 'text-warn' : games < FEW && 'text-muted')} title={`${games} ${games === 1 ? 'game' : 'games'}`}>{score === null ? '' : pct(score)}</span>
      </span>
      {children && <span className="relative block truncate px-2.5 text-[13px]">{children}</span>}
    </>
  );
  return to ? <Link to={to} className={cx(cls, 'hover:bg-raised')}>{body}</Link> : <div className={cls}>{body}</div>;
}
