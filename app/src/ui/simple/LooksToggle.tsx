// The "Three looks" switch: one question asked three times, "what can be taken?", shown in the colours of the
// questions on the board. Red: what of mine can they take (Threat?). Blue: what of theirs can I take (Chance?).
// A dashed red ring: after my move, what of mine can they take (Safe?). The switch is remembered on this computer and
// is shared by every page that shows the colours.
import { create } from 'zustand';
import { Toggle, cx } from '../kit';
import { useVisionOverlay } from '../train/vision/VisionToggle';
import { LOOKS_SHOWN, LOOKS_TITLE, LOOK_DOT, LOOK_LINES, type LookMark } from '../../simple/looks';

const KEY = 'cc-three-looks';

function readSaved(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export const useLooks = create<{ on: boolean; set(on: boolean): void }>((set) => ({
  on: readSaved(),
  set(on) {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      // private browsing: the switch still works for this visit
    }
    set({ on });
    // the colours and the older "Board vision" marks never draw at once: switching one on switches the other off
    if (on && useVisionOverlay.getState().on) useVisionOverlay.getState().set(false);
  },
}));

useVisionOverlay.subscribe((s) => {
  if (s.on && useLooks.getState().on) useLooks.getState().set(false);
});

type LookLine = (typeof LOOK_LINES)[number];

/** A mark's dot: filled for red and blue; for the ring a hollow red circle, dashed where it is big enough to see. */
function LookDot({ line, className, dashed = true }: { line: LookLine; className: string; dashed?: boolean }) {
  const color = LOOK_DOT[line.tone];
  return line.ring
    ? <span className={cx('shrink-0 rounded-full border-2', className)} style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} aria-hidden />
    : <span className={cx('shrink-0 rounded-full', className)} style={{ background: color }} aria-hidden />;
}

/** The three marks with their question, as a small list. */
export function LooksLegend({ className }: { className?: string }) {
  return (
    <ul className={className ?? 'space-y-1.5'}>
      {LOOK_LINES.map((l) => (
        <li key={l.tone} className="flex items-center gap-2 text-sm">
          <LookDot line={l} className="h-3 w-3" />
          <span>
            <span className="font-medium">{l.title}:</span> <span className="text-muted">{l.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The switch itself. `pill`: a small button for a row of board buttons (the game pages), the same size as the
 * "Board vision" button beside it; `compact` then hides its words (full screen).
 */
export function LooksToggle({ help, pill = false, compact = false }: { help?: string; pill?: boolean; compact?: boolean }) {
  const on = useLooks((s) => s.on);
  const set = useLooks((s) => s.set);
  if (pill) {
    return (
      <button
        type="button"
        onClick={() => set(!on)}
        aria-pressed={on}
        aria-label="Colours: what can be taken"
        title={help ?? LOOKS_TITLE}
        className={cx(
          'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors',
          on ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line bg-surface text-muted hover:bg-raised hover:text-ink',
        )}
      >
        <span className="inline-flex gap-0.5" aria-hidden>
          {LOOK_LINES.map((l) => <LookDot key={l.tone} line={l} className="h-2 w-2" dashed={false} />)}
        </span>
        {!compact && 'Colours'}
      </button>
    );
  }
  return <Toggle checked={on} onChange={set} label="Colour what can be taken on the board" help={help} />;
}

/**
 * The sentences under the board, each with a dot in its colour: at most LOOKS_SHOWN per colour, then "and N more".
 * `agreed` false: the engine does not back the simple rule on this move, so nothing is coloured (`why`: a more
 * exact line, for example when the engine has not checked the move yet).
 */
export function LooksNotes({ marks, agreed, why, className }: { marks: LookMark[]; agreed: boolean; why?: string; className?: string }) {
  const box = cx('cc-fade-in rounded-xl border border-line/70 bg-surface p-3', className);
  if (!agreed) {
    return <div className={box}><p className="text-sm text-muted">{why ?? 'No colours on this move: the engine does not agree with the simple rule here.'}</p></div>;
  }
  if (!marks.length) {
    return <div className={box}><p className="text-sm text-muted">Nothing can be taken here.</p></div>;
  }
  return <div className={box}><LooksList marks={marks} /></div>;
}

/** The sentences of some marks, each with a dot in its colour: at most LOOKS_SHOWN per colour, then "and N more". */
export function LooksList({ marks, className }: { marks: LookMark[]; className?: string }) {
  return (
    <ul className={cx('space-y-1.5', className)}>
      {LOOK_LINES.flatMap((line) => {
        const t = line.tone;
        const all = marks.filter((m) => m.tone === t);
        const rows = all.slice(0, LOOKS_SHOWN).map((m) => (
          <li key={`${t}-${m.square}`} className="flex items-start gap-2 text-sm">
            <LookDot line={line} className="mt-1 h-3 w-3" />
            <span>{m.text}</span>
          </li>
        ));
        if (all.length > LOOKS_SHOWN) {
          rows.push(
            <li key={`${t}-more`} className="pl-[18px] text-sm text-muted">
              and {all.length - LOOKS_SHOWN} more
            </li>,
          );
        }
        return rows;
      })}
    </ul>
  );
}
