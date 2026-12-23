// The two hint switches as square icon buttons, for the row of buttons under a board. Pressed looks like the other
// switches of that row (the pen, the square names). `size`: "md" is the game page's 40px row, "sm" the 36px pill rows
// of the free board and the play page. The shortcut key is in the title, as on the game page's other buttons.
// `rail`: the same two switches as tools of the board frame's rail (ui/frame): a 52px tile each, the icon with a short
// name under it and the key in the corner, like RailButton (board/BoardTools.tsx).
// A pressed switch whose arrow is still being worked out breathes softly; after an engine problem it carries a red dot
// and its title says what went wrong (useHintArrows gives both: `waiting`, `problem`).
import { Crosshair, Star, type LucideIcon } from 'lucide-react';
import { cx } from '../kit';
import { HINT_KEYS } from './keys';
import { useHints, type HintKind } from './store';
import { HINT_LABEL, hintTitle } from './words';

const BASE = 'relative inline-flex shrink-0 items-center justify-center rounded-lg border transition-colors';
const SIZE = { md: 'h-10 w-10', sm: 'h-9 w-9' } as const;
const OFF = 'border-line bg-raised text-muted hover:text-ink';
const ON = 'border-accent/50 bg-accent/15 text-accent';

/** The rail's tile: the look of RailButton (board/BoardTools.tsx). */
const RAIL = 'relative flex h-[52px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[10px] border transition-colors';
const RAIL_OFF = 'border-line bg-surface text-ink hover:bg-raised';
const RAIL_ON = 'border-accent/60 bg-accent/15 text-accent';
/** The short name under the icon in the rail. */
const RAIL_NAME: Record<HintKind, string> = { best: 'Best', threat: 'Threat' };

const BUTTONS: { kind: HintKind; Icon: LucideIcon }[] = [
  // the star is the sign of the "Best move" mark (board/labels.ts)
  { kind: 'best', Icon: Star },
  { kind: 'threat', Icon: Crosshair },
];

export function HintToggles({ size = 'md', rail = false, className, waiting = false, problem = null }: {
  size?: 'md' | 'sm';
  /** Tiles for the board frame's rail (size is not used then). */
  rail?: boolean;
  className?: string;
  /** The engine is still working out an arrow that is switched on. */
  waiting?: boolean;
  /** The engine's last problem, in words (useHintArrows `problem`). */
  problem?: string | null;
}) {
  const showBest = useHints((s) => s.showBest);
  const showThreat = useHints((s) => s.showThreat);
  const toggle = useHints((s) => s.toggle);
  return (
    <>
      {BUTTONS.map(({ kind, Icon }) => {
        const on = kind === 'best' ? showBest : showThreat;
        const trouble = on && !!problem;
        const breathing = on && waiting && !trouble;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={on}
            aria-label={HINT_LABEL[kind]}
            aria-keyshortcuts={HINT_KEYS[kind]}
            aria-busy={breathing ? true : undefined}
            title={hintTitle(kind, on ? problem : null)}
            onClick={() => toggle(kind)}
            className={rail ? cx(RAIL, on ? RAIL_ON : RAIL_OFF, className) : cx(BASE, SIZE[size], on ? ON : OFF, className)}
          >
            {rail ? (
              <>
                <span className="flex h-5 items-center" aria-hidden>
                  <Icon size={17} className={breathing ? 'animate-pulse' : undefined} />
                </span>
                <span className={cx('text-[10px] leading-tight', on ? 'text-accent' : 'text-muted')} aria-hidden>{RAIL_NAME[kind]}</span>
                <span className="absolute top-0.5 right-1 text-[9px] text-muted" aria-hidden>{HINT_KEYS[kind].toUpperCase()}</span>
                {trouble && <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-bad" aria-hidden />}
              </>
            ) : (
              <>
                <Icon size={size === 'md' ? 17 : 16} aria-hidden className={breathing ? 'animate-pulse' : undefined} />
                {trouble && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-bad" aria-hidden />}
              </>
            )}
          </button>
        );
      })}
    </>
  );
}

export default HintToggles;
