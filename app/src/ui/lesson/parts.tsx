// The parts of the lesson's panel: the answers to "What did you have in mind?", the reason step by step, and the end. The talk
// itself is the one of every talk with the coach (coach/talk/Talk.tsx). What is said and when comes from coach/brain; these
// only show it.
import type { ReactNode } from 'react';
import { dotsOf, type Lesson, type Run } from '../../coach/brain/lesson';
import { MIND_SAYS, MINDS, type Mind } from '../../coach/brain/talk';
import { writeMove } from '../../coach/brain/judge';
import type { LessonMoment } from '../../coach/brain/moments';
import { questionBoard } from '../../coach/lesson/board';
import type { TalkLine } from '../../coach/talk/Talk';
import type { WhyStep } from '../../core/why';
import { FRAMEWORK, LINE_COLOR, SAFE_QUESTION, type LineId } from '../../framework/lines';
import { PANEL_SMALL } from '../frame/SidePanel';
import { cx } from '../kit';

/** "What did you have in mind?": six answers, always in the same place. */
export function MindAnswers({ onPick }: { onPick: (m: Mind) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5" data-minds>
      {MINDS.map((x, i) => (
        <button key={x.id} type="button" title={`Key ${i + 1}`} onClick={() => onPick(x.id)}
          className="min-h-12 rounded-lg border border-line bg-raised px-2.5 py-1.5 text-left text-sm leading-snug hover:bg-line/60">
          {x.say}
        </button>
      ))}
    </div>
  );
}

export interface MaybePress { mind: (m: Mind, words: string) => void; move: (uci: string) => void; hint: () => void }
/** What was said in the lesson as lines of the talk; under the coach's "Do you mean this?" stand the answers to press. */
export function linesOf(l: Lesson, part: string, press: MaybePress): (TalkLine & { id: number })[] {
  return l.says.map((s) => ({ ...s, key: `${part}:${s.id}`, ...(l.maybe?.at === s.id ? { under: <MaybeAnswers lesson={l} press={press} /> } : {}) }));
}
function MaybeAnswers({ lesson, press }: { lesson: Lesson; press: MaybePress }) {
  const { minds = [], moves = [], hint, words } = lesson.maybe!;
  const fen = lesson.maybe!.fen ?? questionBoard(lesson);
  return (
    <div className="flex flex-wrap gap-1.5" data-maybe>
      {minds.map((x) => <button key={x} type="button" className={PANEL_SMALL} onClick={() => press.mind(x, words)}>{MIND_SAYS[x]}</button>)}
      {fen && moves.map((uci) => <button key={uci} type="button" className={PANEL_SMALL} onClick={() => press.move(uci)}>{writeMove(fen, uci)}</button>)}
      {hint && <button type="button" className={PANEL_SMALL} onClick={press.hint}>Yes, a hint</button>}
    </div>
  );
}
/** He was misunderstood: the question before comes back. */
export function NotThat({ onPress }: { onPress: () => void }) {
  return <button type="button" onClick={onPress} className="ml-auto block text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink" data-not-that>That's not what I meant</button>;
}

/** The reason, one step after another. The step he looks at is on the board. `first`: how many steps stand above these. */
export function WhySteps({ steps: all, on, onPick, first = 0 }: { steps: WhyStep[]; on: number | null; onPick: (i: number) => void; first?: number }) {
  const steps = all.map((s, k) => ({ s, i: first + k }));
  return (
    <ol className="space-y-1.5" data-why-steps>
      {steps.map(({ s, i }) => (
        <li key={i} className="cc-say">
          <button type="button" aria-pressed={on === i} onClick={() => onPick(i)} title="Show this on the board"
            className={cx('flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-[15px] leading-snug transition-colors', on === i ? 'border-accent/50 bg-accent/10' : 'border-line hover:bg-raised')}>
            <span className={cx('mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold', on === i ? 'bg-accent text-deep' : 'bg-raised text-muted')} aria-hidden>{i + 1}</span>
            <span className="min-w-0">{s.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The question that would have caught it, in its colour, word for word as beside every board. */
export function Question({ q, lead }: { q: { line: LineId; safe: boolean }; lead?: ReactNode }) {
  const line = FRAMEWORK.find((l) => l.id === q.line)!;
  const [name, ...rest] = (q.safe ? SAFE_QUESTION : `${line.name} ${line.question}`).split(' ');
  return (
    <div className="cc-say" data-question-catch={q.safe ? 'safe' : q.line}>
      {lead && <p className="mb-1 text-sm text-muted">{lead}</p>}
      <p className="flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[15px] leading-snug" style={{ borderColor: `color-mix(in srgb, ${LINE_COLOR[line.tone]} 55%, transparent)`, background: `color-mix(in srgb, ${LINE_COLOR[line.tone]} 10%, transparent)` }}>
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: LINE_COLOR[line.tone] }} aria-hidden />
        <span><b className="font-semibold">{name}</b> {rest.join(' ')}</span>
      </p>
    </div>
  );
}

/** One dot per moment: done, the one on the board, still to come. */
export function Dots({ lesson }: { lesson: Lesson }) {
  const dots = dotsOf(lesson);
  if (!dots.length) return null;
  const at = lesson.over || lesson.stage === 'hello' ? null : lesson.i + 1;
  return (
    <span className="flex items-center gap-1.5" role="img" aria-label={at ? `Moment ${at} of ${dots.length}` : `${dots.length} moments`} title={at ? `Moment ${at} of ${dots.length}` : undefined} data-dots>
      {dots.map((d, i) => <span key={i} className={cx('h-2 rounded-full transition-all', d === 'now' ? 'w-5 bg-accent' : d === 'done' ? 'w-2 bg-accent/60' : 'w-2 bg-line')} />)}
    </span>
  );
}

const FOUND: Record<NonNullable<Run['found']>, { text: string; cls: string }> = {
  first: { text: 'Found at once', cls: 'text-good' },
  later: { text: 'Found', cls: 'text-good' },
  shown: { text: 'Shown', cls: 'text-muted' },
};

/** The moments of the lesson at its end: press one to see its reason again. */
export function MomentList({ lesson, onPick }: { lesson: Lesson; onPick: (i: number) => void }) {
  return (
    <ul className="space-y-1.5" data-moments>
      {lesson.moments.map((m, i) => {
        const r = lesson.runs[i];
        const f = r.found ? FOUND[r.found] : null;
        return (
          <li key={`${m.gameId}:${m.ply}`} className="cc-say">
            <button type="button" onClick={() => onPick(i)} title="See the reason again"
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-line px-3 py-1.5 text-left text-[15px] hover:bg-raised">
              <span className="min-w-0 truncate">{r.extra ? 'One more like it' : <>Move {m.moveNumber}: <b className="font-semibold">{momentSan(m)}</b></>}</span>
              {f && <span className={cx('ml-auto shrink-0 text-sm', f.cls)}>{f.text}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
const momentSan = (m: LessonMoment): string => (m.color === 'black' ? `...${m.san}` : m.san);
