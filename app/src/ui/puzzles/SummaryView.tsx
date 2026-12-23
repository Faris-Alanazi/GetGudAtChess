// How a session went: the numbers that say something about it, the one thing to do next, and every item as a row that opens
// again on the study board. After a part of today's 30 minutes the next thing is the next part (DayNext).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { visionLevel } from '../../eval';
import { useApp } from '../../store/useApp';
import type { Trainer } from '../../trainer/types';
import { Button, Card, Page, Stat, cx } from '../kit';
import { DayLine, DayNext } from '../train/day';
import { ItemBoard } from './ItemBoard';
import { homeWords } from './pageWords';
import { settled, type Taken } from './play';
import { againWords, howItWent, noteOf, partOf, statsOf, timeWords, type Finished } from './summary';
import { MODE_TITLE, itemWords, tagsOf } from './words';

/** The numbers share the width of the card, however many there are. */
const COLUMNS: Record<number, string> = { 1: 'sm:grid-cols-2', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };

export function SummaryView({ trainer, finished, onAgain, onHome }: {
  trainer: Trainer;
  finished: Finished;
  /** The same practice once more. */
  onAgain: () => void;
  onHome: () => void;
}) {
  const { choice, done } = finished;
  const [open, setOpen] = useState<number | null>(null);
  // back from an item: the list stands where it was, with that row chosen
  const from = useRef<{ row: number; y: number } | null>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    if (open !== null || !from.current) return;
    window.scrollTo(0, from.current.y);
    rows.current[from.current.row]?.focus({ preventScroll: true });
  }, [open]);

  const now = useMemo(() => Date.now(), []);
  const looks = useApp((s) => s.visionAttempts);
  const vision = useMemo(() => visionLevel(looks), [looks]);
  if (open !== null) {
    return <Again taken={done[open]} n={open + 1} of={done.length} mode={choice.mode} onBack={() => setOpen(null)} />;
  }
  const { mode } = choice;
  // the mixed questions belong to the day: how they go on, only the day knows
  const again = mode === 'today' ? null : againWords(mode, trainer.ready);
  const buttons = (
    <div className="flex flex-wrap gap-2">
      <Button variant="primary" className="min-w-36" autoFocus onClick={again ? onAgain : onHome} data-start="again">{again ?? homeWords(mode)}</Button>
      {again && <Button onClick={onHome}>{homeWords(mode)}</Button>}
    </div>
  );
  const stats = statsOf(finished, now, vision);
  // a mixed session names the kind of each question, as the Train page does
  const mixed = new Set(done.map((d) => partOf(d.item))).size > 1;
  return (
    <Page title={MODE_TITLE[mode]} subtitle={howItWent(finished) || undefined}>
      {trainer.error && <p className="text-sm text-bad" role="alert">Something could not be read or saved: {trainer.error}</p>}
      <Card>
        <div className={cx('grid grid-cols-2 gap-2', COLUMNS[stats.length])} data-stats>
          {stats.map((s) => <Stat key={s.label} {...s} />)}
        </div>
        <DayLine className="mb-3 mt-4" />
        {/* a rush is over however it ended; the mix by its minutes (SessionScreen), or when there is nothing left to ask */}
        {mode === 'today' ? <DayNext part="mix" finished={finished.ended === 'all'} />
          : mode === 'rush' ? <DayNext part="rush" finished or={buttons} /> : buttons}
      </Card>
      <Card title="Your answers" action={<span className="text-xs text-muted">Open one to see why</span>}>
        <ol className="-mx-2" data-rows>
          {done.map((t, i) => {
            const side = [mixed && MODE_TITLE[partOf(t.item)], noteOf(t)].filter(Boolean).join(' · ');
            return (
              <li key={i} className="border-t border-line/60 first:border-t-0">
                <button
                  type="button"
                  ref={(el) => { rows.current[i] = el; }}
                  onClick={() => { from.current = { row: i, y: window.scrollY }; setOpen(i); }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-raised"
                >
                  {t.result.ok ? <Check size={18} className="shrink-0 text-good" aria-label="Right" /> : <X size={18} className="shrink-0 text-bad" aria-label="Wrong" />}
                  <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                    <span className="block truncate text-sm font-medium">{itemWords(t.item).about}</span>
                    {side && <span className="block truncate text-xs text-muted">{side}</span>}
                  </span>
                  <span className="shrink-0 text-sm text-muted tabular">{timeWords(t.result.ms)}</span>
                  <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      </Card>
    </Page>
  );
}

/** One of the items again, with its answer out, on the same board he had. */
function Again({ taken, n, of, mode, onBack }: { taken: Taken; n: number; of: number; mode: Finished['choice']['mode']; onBack: () => void }) {
  const play = useMemo(() => settled(taken.play), [taken]);
  return (
    <ItemBoard item={taken.item} play={play} n={n} title={MODE_TITLE[mode]} badge={`${n} of ${of}`} tags={tagsOf(taken.item, mode)}
      next={{ label: 'Back to the list', back: true, onClick: onBack }} />
  );
}
