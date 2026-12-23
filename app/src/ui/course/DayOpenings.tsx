// The openings of today's 30 minutes (/train/openings?day=1): one line after the other, over all his openings. Those whose
// day has come are played from memory first, then a new one is learned. When the five minutes are over, the line he is on
// is the last one, and the gold button leads to the next part (frame.tsx).
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { OPENINGS } from '../../course/lines';
import { shelf } from '../../course/shelf';
import { useCourse } from '../../course/store';
import { stepNow } from '../../course/today';
import { treeOf } from '../../course/tree';
import { linesInOrder } from '../../course/walk';
import { shipAllWorlds, worldFirst } from '../../course/worldFile';
import { useDay, useMinutesLeft, useTrainClock } from '../train/day';
import { OpeningPage } from './OpeningPage';

/** When the day has no minutes left for them, and he wants some all the same. */
const SOME_MORE = 5 * 60_000;

/** The line to do now, over all his openings, as his progress stands at this moment. */
function lineNow(after?: string) {
  const { progress } = useCourse.getState();
  const shelved = shelf(OPENINGS, progress).map((o) => ({ opening: o, ids: linesInOrder(treeOf(o), (n) => worldFirst(n)) }));
  return stepNow(shelved, progress, Date.now(), after);
}

export function DayOpenings() {
  const day = useDay();
  // which reply is met most decides the order of new lines
  const [shipped, setShipped] = useState(false);
  useEffect(() => {
    let on = true;
    void shipAllWorlds().then(() => on && setShipped(true));
    return () => { on = false; };
  }, []);
  return day.loading || !shipped ? null : <Lines minutes={day.left.openings ?? SOME_MORE} />;
}

function Lines({ minutes }: { minutes: number }) {
  const clock = useTrainClock('openings');
  const [most] = useState(minutes);
  const left = useMinutesLeft(clock, most)!;
  const [{ n, step }, setLine] = useState(() => ({ n: 0, step: lineNow() }));
  // he knows every line and none is due: the day has no openings then
  if (!step) return <Navigate to="/" replace />;
  return (
    <OpeningPage key={n} opening={step.opening} startLine={step.lineId}
      day={{ tab: step.how === 'learn' ? 'learn' : 'practice', left, after: lineNow, go: (to) => setLine({ n: n + 1, step: to }) }} />
  );
}
