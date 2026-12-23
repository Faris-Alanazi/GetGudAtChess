// What the arrows on an answer mean, as three dots with two or three words each: one meaning per colour,
// the same on every training screen. Only the colours on the board right now are listed.
import { ARROW_COLOR } from './Board';

export type ArrowKeyColour = 'green' | 'red' | 'orange';

export const ARROW_MEANING: Record<ArrowKeyColour, string> = {
  green: 'Best move',
  red: 'Your move',
  orange: 'In your game',
};

const ORDER: ArrowKeyColour[] = ['green', 'red', 'orange'];

export function ArrowKey({ colours }: { colours: (string | undefined)[] }) {
  const shown = ORDER.filter((c) => colours.includes(c));
  if (!shown.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted" aria-label="What the arrows mean">
      {shown.map((c) => (
        <li key={c} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: ARROW_COLOR[c] }} aria-hidden />
          {ARROW_MEANING[c]}
        </li>
      ))}
    </ul>
  );
}

export default ArrowKey;
