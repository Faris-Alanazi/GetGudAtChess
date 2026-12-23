// The answer of one look, once checked: how it went in one line, then every piece with a sentence, in the colours of the
// marks on the board: green found, yellow missed, red tapped by mistake (with the reason why it is no answer).
import { Check, X } from 'lucide-react';
import type { Color } from '../../../contracts/types';
import { nameOn, type Picture } from '../../../core';
import { cx } from '../../kit';
import { lookLines, whyNot, type Checked } from './marks';
import { checkedWords } from './round';

/** What the marks on the board mean, for the line under it. */
export const CHECKED_KEY = 'Green: found. Yellow: missed. Red: not an answer.';

const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

function Line({ dot, text }: { dot: string; text: string }) {
  return (
    <li className="flex items-start gap-2">
      <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm', dot)} aria-hidden />
      <span>{text}</span>
    </li>
  );
}

export function LookAnswer({ picture, checked, viewer, verdict = true }: {
  picture: Picture;
  checked: Checked;
  viewer: Color;
  /** The line on how it went; false where that stands somewhere else already. */
  verdict?: boolean;
}) {
  const { clean, text } = checkedWords(checked);
  const Icon = clean ? Check : X;
  const lines = lookLines(picture, checked.look, viewer);
  return (
    <div className="cc-fade-in" data-look-answer>
      {verdict && <p className={cx('flex items-center gap-2 text-base font-semibold', clean ? 'text-good' : 'text-bad')}><Icon size={18} className="shrink-0" aria-hidden /> {text}</p>}
      {(lines.length > 0 || checked.wrong.length > 0) && (
        <ul className="mt-2 space-y-1.5 text-sm">
          {lines.map((l) => <Line key={l.square} dot={checked.found.includes(l.square) ? 'bg-good' : 'bg-warn'} text={l.text} />)}
          {checked.wrong.map((s) => (
            <Line key={`wrong-${s}`} dot="bg-bad" text={`${capital(nameOn(picture.fenAfter, s, viewer))}: ${whyNot(picture, checked.look, s, viewer)}`} />
          ))}
        </ul>
      )}
    </div>
  );
}
