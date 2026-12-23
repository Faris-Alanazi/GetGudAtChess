// "Before every move": the framework beside every board to think on. One list for the whole app
// (src/framework/lines.ts). Display only: it never tells the move, it only says which question to ask.
// Every row ends with a small shield in its own colour: Safe?, part of every step. The Safe? sentence is in the
// shield's tooltip and under the lit row. A move that was not safe marks the shield: on every row before the
// better move is known (a hint, a stop), on the lit row after it.
//   FrameworkSide   a part of the panel beside the board on a wide screen: the panel has the border, the list none of its own
//   FrameworkUnder  a strip of boxes under the board on a phone; a tap on it opens the words
// One switch shows or hides it everywhere, and it is remembered with the settings.
import { useEffect, useState } from 'react';
import { Eye, EyeOff, ListChecks, ShieldCheck } from 'lucide-react';
import {
  FRAMEWORK, FRAMEWORK_TITLE, LINE_COLOR, SAFE_QUESTION, SAFE_WHY, type FrameworkLine, type LineTone,
} from '../../framework/lines';
import { useApp } from '../../store/useApp';
import { cx } from '../kit';
import { rowLook, safeLineOn, shieldOn, wordOn, type PanelState, type RowLook } from './look';

export interface FrameworkProps extends Omit<PanelState, 'cueOn'> {
  /** The reminder lights again each time this changes. */
  cueKey?: string | number;
}

/** The colours of the questions (lines.ts), for a dot in front of a question's name on other pages. */
export const DOT = LINE_COLOR;
const CUE_MS = 2500;

/** How a row looks, in the colour of its question. Written out in full, so the style sheet finds every class. */
const LOOK: Record<LineTone, Record<RowLook, string>> = {
  red: {
    plain: 'border-line/70 bg-surface',
    cue: 'border-bad/70 bg-bad/10',
    found: 'cc-fade-in border-bad bg-bad/12 ring-2 ring-bad/40',
    stop: 'cc-fade-in border-bad bg-bad/20 ring-2 ring-bad/60',
  },
  blue: {
    plain: 'border-line/70 bg-surface',
    cue: 'border-info/70 bg-info/10',
    found: 'cc-fade-in border-info bg-info/12 ring-2 ring-info/40',
    stop: 'cc-fade-in border-info bg-info/20 ring-2 ring-info/60',
  },
  green: {
    plain: 'border-line/70 bg-surface',
    cue: 'border-good/70 bg-good/10',
    found: 'cc-fade-in border-good bg-good/12 ring-2 ring-good/40',
    stop: 'cc-fade-in border-good bg-good/20 ring-2 ring-good/60',
  },
};

/** A marked word, or the marked Safe? sentence. */
const MARK = 'rounded bg-accent px-1 py-px font-semibold text-deep';
const SHIELD_TITLE = `${SAFE_QUESTION}\n${SAFE_WHY}`;

/** Shown or hidden: one switch for every screen. */
export function useFrameworkShown(): [boolean, (v: boolean) => void] {
  const shown = useApp((s) => s.settings.showChecklist !== false);
  const save = useApp((s) => s.saveSettings);
  return [shown, (v) => { save({ showChecklist: v }).catch(() => {}); }];
}

/** True for a moment after `key` changes (while `on`). */
function useMoment(on: boolean, key: string | number | undefined): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) {
      setShown(false);
      return;
    }
    setShown(true);
    const t = window.setTimeout(() => setShown(false), CUE_MS);
    return () => window.clearTimeout(t);
  }, [on, key]);
  return shown;
}

function usePanel(p: FrameworkProps): PanelState {
  const cueOn = useMoment(!!p.cue, p.cueKey);
  return { lit: p.lit, tone: p.tone, cue: p.cue, cueOn, shields: p.shields };
}

function Dot({ line, small }: { line: FrameworkLine; small?: boolean }) {
  return (
    <span
      className={cx('flex shrink-0 items-center justify-center rounded-full font-bold text-deep', small ? 'h-4 w-4 text-[10px]' : 'h-6 w-6 text-xs')}
      style={{ background: DOT[line.tone] }}
      aria-hidden
    >
      {line.n}
    </span>
  );
}

/** Safe?, at the end of a row: a small shield in the row's colour, marked when this move was not safe. */
function Shield({ line, on, small }: { line: FrameworkLine; on: boolean; small?: boolean }) {
  return (
    <span
      role="img"
      aria-label={on ? 'Safe?, marked' : 'Safe?'}
      title={SHIELD_TITLE}
      className={cx('flex shrink-0 items-center justify-center rounded-full', small ? 'h-4 w-4' : 'h-6 w-6', on && 'bg-accent')}
    >
      <ShieldCheck size={small ? 11 : 14} style={{ color: on ? 'var(--color-deep)' : DOT[line.tone] }} aria-hidden />
    </span>
  );
}

/** What a line asks: its question or lead-in, then its words with the ones the move shows marked. */
function Ask({ line, state }: { line: FrameworkLine; state: PanelState }) {
  if (!line.words.length) return <>{line.ask}</>;
  return (
    <>
      {line.ask && `${line.ask} `}
      {line.words.map((w, i) => (
        <span key={w}>
          {i > 0 && <span aria-hidden> · </span>}
          <span className={cx(wordOn(line.id, w, state.lit) && MARK)}>{w}</span>
        </span>
      ))}
    </>
  );
}

function Rows({ state }: { state: PanelState }) {
  return (
    <ol className="space-y-1" aria-label={FRAMEWORK_TITLE}>
      {FRAMEWORK.map((line) => {
        const look = rowLook(line.id, state);
        const shield = shieldOn(line.id, state);
        return (
          <li
            key={line.id}
            aria-current={look === 'found' || look === 'stop' ? 'true' : undefined}
            className={cx('flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 transition-colors duration-700', LOOK[line.tone][look])}
          >
            <Dot line={line} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{line.name}</span>
              <span className="block text-[13px] leading-snug text-muted"><Ask line={line} state={state} /></span>
              {safeLineOn(line.id, state) && (
                <span className="cc-fade-in mt-0.5 block text-xs leading-snug text-muted">
                  <span className={cx(shield && MARK)}>{SAFE_QUESTION}</span>
                </span>
              )}
            </span>
            <Shield line={line} on={shield} />
          </li>
        );
      })}
    </ol>
  );
}

/** The list by itself, for a page that shows it with no board beside it. */
export function FrameworkList() {
  return <Rows state={{}} />;
}

function ShowButton({ onShow, className }: { onShow: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onShow}
      className={cx('inline-flex min-h-8 items-center gap-1.5 text-[13px] text-muted hover:text-ink', className)}
    >
      <Eye size={14} aria-hidden /> {FRAMEWORK_TITLE}
    </button>
  );
}

/** Wide screens: a part of the panel beside the board. */
export function FrameworkSide(p: FrameworkProps) {
  const [shown, setShown] = useFrameworkShown();
  const state = usePanel(p);
  if (!shown) return <ShowButton onShow={() => setShown(true)} className="hidden w-full lg:inline-flex" />;
  return (
    <section className="hidden lg:block" data-framework>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><ListChecks size={16} className="text-muted" aria-hidden /> {FRAMEWORK_TITLE}</h2>
        <button type="button" onClick={() => setShown(false)} className="-mr-2 inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-raised hover:text-ink">
          <EyeOff size={15} aria-hidden /> Hide
        </button>
      </div>
      <Rows state={state} />
    </section>
  );
}

/** Phones: a strip of boxes under the board. A tap opens the words; the lit question shows its words by itself. */
export function FrameworkUnder(p: FrameworkProps & { className?: string }) {
  const [shown, setShown] = useFrameworkShown();
  const [open, setOpen] = useState(false);
  const state = usePanel(p);
  if (!shown) return <ShowButton onShow={() => setShown(true)} className={cx('lg:hidden', p.className)} />;
  const litLine = state.lit ? FRAMEWORK.find((l) => l.id === state.lit!.line) : undefined;
  return (
    <div className={cx('lg:hidden', p.className)}>
      {/* the whole strip is one button: a tap opens the words of every question */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={FRAMEWORK_TITLE}
        className="grid w-full grid-cols-3 gap-1.5"
      >
        {FRAMEWORK.map((line) => (
          <span
            key={line.id}
            className={cx('flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border px-1 transition-colors duration-700', LOOK[line.tone][rowLook(line.id, state)])}
          >
            <Dot line={line} small />
            <span className="truncate text-xs font-semibold">{line.name}</span>
            {shieldOn(line.id, state) && <Shield line={line} on small />}
          </span>
        ))}
      </button>
      {open ? (
        <div className="mt-1.5">
          <Rows state={state} />
          <button type="button" onClick={() => setShown(false)} className="mt-1 inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-raised hover:text-ink">
            <EyeOff size={15} aria-hidden /> Hide
          </button>
        </div>
      ) : litLine && (
        <p className="cc-fade-in mt-1 text-[13px] leading-snug text-muted">
          <span className="font-semibold text-ink">{litLine.name}</span> <Ask line={litLine} state={state} />
          {shieldOn(litLine.id, state) && <> <span className={MARK}>{SAFE_QUESTION}</span></>}
        </p>
      )}
    </div>
  );
}
