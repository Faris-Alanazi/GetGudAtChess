// The small row of tools next to a board: the pen (draw on the board) and the square names.
// Every screen with a board to work on shows it (pen.test.ts checks that).
import { useEffect, type ReactNode } from 'react';
import { useApp } from '../../store/useApp';
import { useLocation } from 'react-router-dom';
import { Eraser, PenLine } from 'lucide-react';
import { ARROW_COLOR } from './Board';
import { PEN_COLOURS, usePen } from './pen';
import { SquareNamesToggle } from './SquareNamesToggle';

const PILL = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors';
const PILL_OFF = 'border-line bg-raised text-muted hover:text-ink';
const PILL_ON = 'border-accent/50 bg-accent/15 text-accent';

/** The pen: on or off; while on, its colours and "clear". */
export function PenTools() {
  const on = usePen((s) => s.on);
  const brush = usePen((s) => s.brush);
  const set = usePen((s) => s.set);
  const setBrush = usePen((s) => s.setBrush);
  const clear = usePen((s) => s.clear);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => set(!on)}
        title={on ? 'Stop drawing' : 'Draw on the board: tap a square to colour it, drag for an arrow. With a mouse the right button draws at any time.'}
        className={`${PILL} ${on ? PILL_ON : PILL_OFF}`}
      >
        <PenLine size={15} aria-hidden /> Draw
      </button>
      {on && PEN_COLOURS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Draw in ${c}`}
          aria-pressed={brush === c}
          onClick={() => setBrush(c)}
          className={`h-9 w-9 rounded-lg border-2 ${brush === c ? 'border-ink' : 'border-transparent'}`}
          style={{ background: ARROW_COLOR[c] }}
        />
      ))}
      {on && (
        <button type="button" onClick={clear} title="Clear the drawings" aria-label="Clear the drawings" className={`${PILL} ${PILL_OFF}`}>
          <Eraser size={15} aria-hidden />
        </button>
      )}
    </span>
  );
}

/** The pen and the square names, for the row of buttons by a board. */
export function BoardTools({ rail, children }: { /** a column of square tools with short names (the board frame) */ rail?: boolean; children?: ReactNode } = {}) {
  if (rail) return <RailTools>{children}</RailTools>;
  return (
    <>
      <PenTools />
      <SquareNamesToggle />
    </>
  );
}

/** One tool of the column beside the board: an icon with its short name under it. */
export function RailButton({ icon, name, on, title, onClick, keyHint }: {
  icon: ReactNode; name: string; on?: boolean; title: string; onClick: () => void; keyHint?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`relative flex h-[52px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[10px] border transition-colors ${on ? 'border-accent/60 bg-accent/15 text-accent' : 'border-line bg-surface text-ink hover:bg-raised'}`}
    >
      <span className="flex h-5 items-center" aria-hidden>{icon}</span>
      <span className={`text-[10px] leading-tight ${on ? 'text-accent' : 'text-muted'}`} aria-hidden>{name}</span>
      {keyHint && <span className="absolute top-0.5 right-1 text-[9px] text-muted" aria-hidden>{keyHint}</span>}
    </button>
  );
}

/** The column: square names, draw (its colours and "clear" while on), then the page's own tools. */
function RailTools({ children }: { children?: ReactNode }) {
  const names = useApp((s) => s.settings.squareNames === true);
  const saveSettings = useApp((s) => s.saveSettings);
  const on = usePen((s) => s.on);
  const brush = usePen((s) => s.brush);
  const set = usePen((s) => s.set);
  const setBrush = usePen((s) => s.setBrush);
  const clear = usePen((s) => s.clear);
  return (
    <>
      <RailButton icon={<span className="font-mono text-xs font-bold">a1</span>} name="Names" on={names} title={names ? 'Hide the square names' : 'Show the square names'} onClick={() => void saveSettings({ squareNames: !names })} />
      <RailButton icon={<PenLine size={17} />} name="Draw" on={on} title={on ? 'Stop drawing' : 'Draw on the board: tap a square to colour it, drag for an arrow. The right mouse button always draws.'} onClick={() => set(!on)} />
      {on && (
        <div className="grid w-[52px] grid-cols-2 gap-1">
          {PEN_COLOURS.map((c) => (
            <button key={c} type="button" aria-label={`Draw in ${c}`} aria-pressed={brush === c} onClick={() => setBrush(c)}
              className={`h-6 rounded-md border-2 ${brush === c ? 'border-ink' : 'border-transparent'}`} style={{ background: ARROW_COLOR[c] }} />
          ))}
          <button type="button" onClick={clear} title="Clear the drawings" aria-label="Clear the drawings" className="col-span-2 flex h-6 items-center justify-center rounded-md border border-line bg-surface text-muted hover:text-ink">
            <Eraser size={13} aria-hidden />
          </button>
        </div>
      )}
      {children}
    </>
  );
}

/** A line between two groups of tools. */
export const RailLine = () => <hr className="my-0.5 w-8 border-line" />;

/** Leaving a page puts the pen down, so the next board moves pieces again. Mounted once, in App. */
export function PenGuard() {
  const { pathname } = useLocation();
  useEffect(() => {
    usePen.getState().set(false);
  }, [pathname]);
  return null;
}

export default BoardTools;
