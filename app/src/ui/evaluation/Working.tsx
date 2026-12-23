// "Is my training working?" on the Progress page: what he trained, and how often that mistake came up in his real games
// before he began and since. It only says "less often" when luck would hardly do it, and "too early" while it is
// (eval/training.ts). One sentence says it; the numbers, and his level in Board vision, open when he wants them.
import { useEffect, useMemo } from 'react';
import { Activity } from 'lucide-react';
import { visionLevel } from '../../eval';
import { workingLine } from '../../eval/partWords';
import { EFFECT_MIN, trainedKinds, trainedName, trainingEffects, type Effect, type Trained } from '../../eval/training';
import { useRush } from '../../rush/store';
import { useApp } from '../../store/useApp';
import { useTrainerStore } from '../../trainer/store';
import { Badge, Card } from '../kit';
import { VisionNumbers } from './BoardVision';
import { FoldList, FoldRow, shortDate } from './parts';

const SPEEDS = ['rapid', 'blitz'] as const;
const rate = (v: number) => v.toFixed(1);

/** One kind in one speed: the two numbers, and what they say. */
function Cell({ e }: { e: Effect }) {
  return (
    <td className="w-[28%] py-2 pl-3 align-top sm:w-56">
      <span className="block">
        <span className="text-muted">{e.before ? rate(e.before.rate) : '–'} →</span> <b>{e.after.games ? rate(e.after.rate) : '–'}</b>
      </span>
      {e.verdict === 'less' ? <Badge tone="good">Less often</Badge>
        : e.verdict === 'more' ? <Badge tone="warn">More often</Badge>
          : (
            <span className="block text-xs text-muted">
              {e.verdict === 'early' ? `Too early: ${e.missing} more game${e.missing === 1 ? '' : 's'}`
                : e.verdict === 'new' ? 'Too few games before to compare' : 'No clear change yet'}
            </span>
          )}
    </td>
  );
}

/** Every kind he trained, those with a clear change first. */
function Numbers({ kinds, effects }: { kinds: Trained[]; effects: Effect[] }) {
  const clear = new Set(effects.filter((e) => e.verdict === 'less' || e.verdict === 'more').map((e) => e.trained.id));
  const rows = [...kinds].sort((a, b) => Number(clear.has(b.id)) - Number(clear.has(a.id)));
  return (
    <>
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="text-xs text-muted">
            <th className="pb-1 text-left font-normal">Times in 10 games: before, and since</th>
            {SPEEDS.map((s) => <th key={s} className="pb-1 pl-3 text-left font-normal">{s === 'rapid' ? 'Rapid' : 'Blitz'}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-t border-line/50">
              <th scope="row" className="py-2 text-left align-top font-medium">
                {trainedName(t.id)}
                <span className="block text-xs font-normal text-muted">trained since {shortDate(t.since)}</span>
              </th>
              {SPEEDS.map((s) => <Cell key={s} e={effects.find((e) => e.trained.id === t.id && e.speed === s)!} />)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">It only says “less often” or “more often” when luck would hardly make such a change.</p>
    </>
  );
}

export function Working() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const looks = useApp((s) => s.visionAttempts);
  const runs = useRush((s) => s.runs);
  const answers = useTrainerStore((s) => s.answers);
  const runsLoaded = useRush((s) => s.loaded);
  const answersLoaded = useTrainerStore((s) => s.loaded);
  const loaded = runsLoaded && answersLoaded;
  useEffect(() => {
    void useRush.getState().load();
    void useTrainerStore.getState().load();
  }, []);
  const kinds = useMemo(() => (loaded ? trainedKinds(runs, answers, looks) : []), [loaded, runs, answers, looks]);
  const effects = useMemo(() => SPEEDS.flatMap((s) => trainingEffects(games, analyses, kinds, s)), [games, analyses, kinds]);
  const vision = useMemo(() => visionLevel(looks), [looks]);
  const some = kinds.length > 0;
  return (
    <Card title="Is my training working?" icon={Activity}>
      {some ? (
        <>
          <p className="text-lg font-semibold">{workingLine(effects.map((e) => ({ name: trainedName(e.trained.id), verdict: e.verdict })))}</p>
          <p className="text-sm text-muted">How often each mistake came up in your real games, before you trained it and since.</p>
        </>
      ) : (
        <p className="text-sm text-muted">
          {loaded ? `You see it here ${EFFECT_MIN} games after you trained a kind of mistake: whether it comes up less in your real games.` : 'Loading your practice…'}
        </p>
      )}
      {(some || looks.length > 0) && (
        <div className="mt-3">
          <FoldList>
            {some && (
              <FoldRow title="The numbers" right={<span className="shrink-0 text-sm text-muted tabular">{kinds.length} trained</span>}>
                <Numbers kinds={kinds} effects={effects} />
              </FoldRow>
            )}
            {looks.length > 0 && (
              <FoldRow title="Board vision" right={<span className="shrink-0 text-sm font-semibold tabular">Level {vision.level} of 5</span>}>
                <VisionNumbers level={vision} />
              </FoldRow>
            )}
          </FoldList>
        </div>
      )}
    </Card>
  );
}
