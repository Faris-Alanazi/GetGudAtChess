// The talk with the coach on the screen, the same in the lesson, beside a game and on his own page: the coach at the left with his
// face, he at the right. What is said and when comes from elsewhere; this only shows it.
import { useEffect, useRef, type ReactNode } from 'react';
import { Check, GraduationCap, X } from 'lucide-react';
import { WithMoves } from '../../ui/games/review/parts';
import { cx } from '../../ui/kit';

/** One line comes after the other, this far apart, as in a real talk. He never has to wait for them: every button works at once. */
const PACE_MS = 420;
/** What the coach says while the engine looks at a move of his. */
export const LOOKING = 'Let me look…';
/** What he says while his AI thinks about an answer. */
export const THINKING = 'Let me think…';

export interface TalkLine {
  key: string;
  /** 'app': a note of the app itself ("Saved as a practice position."). */
  who: 'coach' | 'you' | 'app';
  text: string;
  tone?: string;
  /** Under the words, in the same line: a small board, a link. */
  under?: ReactNode;
  /** Pressing the line shows its place on the board again. */
  onPick?: () => void;
  /** The coach is saying it now. */
  aloud?: boolean;
}

/** `waiting`: what the coach says while he works on his answer. New lines appear one after another; what was there stands still. */
export function Talk({ lines, waiting, wide }: { lines: TalkLine[]; waiting?: string | false; /** On a page: long lines end before they get hard to read. */ wide?: boolean }) {
  // when each line appears: counted from the moment it came, and never again
  const delays = useRef(new Map<string, number>());
  let t = 0;
  for (const l of lines) {
    if (delays.current.has(l.key)) continue;
    delays.current.set(l.key, t);
    t += l.who === 'you' ? PACE_MS / 2 : PACE_MS;
  }
  const bubble = cx('min-w-0 rounded-2xl px-3 py-1.5 text-left text-[15px] leading-snug', wide && 'max-w-[44rem]');
  return (
    <ol className="space-y-2" aria-live="polite" data-talk>
      {lines.map((l, i) => {
        const wait = { animationDelay: `${delays.current.get(l.key) ?? 0}ms` };
        if (l.who === 'app') return <li key={l.key} className="cc-say px-9 text-sm text-muted" style={wait} data-said="app">{l.text}</li>;
        if (l.who === 'you') {
          return (
            <li key={l.key} className="cc-say flex justify-end pl-10" style={wait} data-said="you">
              <span className={cx(bubble, 'whitespace-pre-wrap break-words rounded-br-md bg-accent/15')}><WithMoves text={l.text} /></span>
            </li>
          );
        }
        const words = (
          <>
            {l.tone === 'good' && <Check size={16} className="mr-1 inline align-[-3px] text-good" aria-label="Right" />}
            {l.tone === 'bad' && <X size={16} className="mr-1 inline align-[-3px] text-bad" aria-label="Not right" />}
            <WithMoves text={l.text} />
          </>
        );
        const cls = cx(bubble, 'rounded-tl-md transition-colors', l.aloud ? 'bg-line' : 'bg-raised');
        return (
          <li key={l.key} className="cc-say flex items-start gap-2 pr-4" style={wait} data-said="coach">
            <Face show={lines[i - 1]?.who !== 'coach'} />
            <div className="min-w-0">
              {l.onPick
                ? <button type="button" onClick={l.onPick} title="Show it on the board again" className={cx(cls, 'block hover:bg-line')}>{words}</button>
                : <span className={cx(cls, 'block w-fit')}>{words}</span>}
              {l.under && <div className="mt-2">{l.under}</div>}
            </div>
          </li>
        );
      })}
      {waiting && (
        <li className="cc-say flex items-start gap-2" style={{ animationDelay: '350ms' }} data-looking>
          <Face show={lines.at(-1)?.who !== 'coach'} />
          <span className={cx(bubble, 'rounded-tl-md bg-raised text-muted')}>{waiting}</span>
        </li>
      )}
    </ol>
  );
}

/** The coach's face, once in front of several lines in a row. */
function Face({ show }: { show: boolean }) {
  return show
    ? <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-deep" aria-hidden><GraduationCap size={16} /></span>
    : <span className="w-7 shrink-0" aria-hidden />;
}

/** Keeps the newest line in view: the part of the panel it stands in scrolls down when something is added under it. */
export function Newest({ on }: { on: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [on]);
  return <div ref={end} aria-hidden />;
}
