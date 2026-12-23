// Where every practice session runs (/train/puzzles, the links of address.ts): the session itself (SessionScreen.tsx) and how
// it went (SummaryView.tsx). It is no page to choose from: that is the Train page, and for a rush its own page, so an
// address with nothing to begin leads there. The mixed questions and a rush are parts of today's 30 minutes (ui/train/day);
// the minutes of every session count.
import { useLayoutEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTrainer } from '../../trainer';
import type { TimePart } from '../../trainer/day';
import type { TrainerMode } from '../../trainer/types';
import { Page } from '../kit';
import { isDayLink, useDay, useTrainClock } from '../train/day';
import { puzzlesLink, readAddress } from './address';
import { SessionScreen } from './SessionScreen';
import { SummaryView } from './SummaryView';
import type { Choice, Finished } from './summary';
import { MODE_TITLE } from './words';

/** Where the minutes of a session count. */
const TIME: Partial<Record<TrainerMode, TimePart>> = { today: 'mix', rush: 'rush' };
/** The mixed questions when the day has no minutes left for them, and he wants some all the same. */
const SOME_MORE = 10 * 60_000;

export default function PuzzlesPage() {
  const { key, search } = useLocation();
  const { mode, aims, clock, start } = readAddress(search);
  if (!mode || !start) return <Navigate to={puzzlesLink({ mode, aims })} replace />;
  return <Practice key={key} choice={{ mode, aims, clock }} />;
}

function Practice({ choice }: { choice: Choice }) {
  const trainer = useTrainer();
  const day = useDay();
  const clock = useTrainClock(TIME[choice.mode] ?? 'single');
  const ofDay = isDayLink(useLocation().search);
  const mix = choice.mode === 'today';
  const go = useNavigate();
  /** How the session went; null while it runs. */
  const [finished, setFinished] = useState<Finished | null>(null);
  /** The page he chose it on. */
  const from = choice.mode === 'rush' && !ofDay ? puzzlesLink({ mode: 'rush', aims: choice.aims }) : '/';
  const home = () => go(from, { replace: true });

  // a link begins its session once: a reload, or the browser's way back to it, opens the page he chose it on instead
  useLayoutEffect(() => {
    window.history.replaceState(window.history.state, '', from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [finished]);

  if (trainer.loading || (mix && day.loading)) {
    return (
      <Page title={MODE_TITLE[choice.mode]}>
        {/* only seen when it takes a moment */}
        <p className="cc-fade-in text-sm text-muted" style={{ animationDelay: '500ms', animationFillMode: 'backwards' }}>Getting your puzzles ready…</p>
      </Page>
    );
  }
  if (finished) return <SummaryView trainer={trainer} finished={finished} onHome={home} onAgain={() => setFinished(null)} />;
  return <SessionScreen trainer={trainer} choice={choice} minutes={mix ? day.left.mix ?? SOME_MORE : null} clock={clock} onHome={home} onFinished={setFinished} />;
}
