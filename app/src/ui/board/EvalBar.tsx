import type { Color } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { evalBarView } from './evalBarView';
import './eval-bar.css';

/**
 * The score bar beside the board, one look on every page that has one (the game review, the mistakes trainer, the
 * openings course and its practice, the analysis board); its width comes from the board frame (BoardFrame.tsx).
 * The light part is White's share and grows from White's side of the board, so it follows the board when it is
 * flipped. The score sits inside the bar at the end of the side that is better: dark figures on the light end, light
 * figures on the dark end (evalBarView.ts says what it shows). The bar glides to a new score, and jumps instead when
 * the computer asks for less motion or the board effects are off (Settings), as the board itself does.
 * `whiteWin` undefined: no score yet, so the bar stays level and shows no number. `off`: the engine is off or not
 * allowed yet (a puzzle being solved): a quiet empty track keeps the bar's place, so the tools beside it never move.
 */
export function EvalBar({ whiteWin, orientation, mate, off }: { whiteWin?: number; orientation: Color; mate?: number; off?: boolean }) {
  const effects = useApp((s) => s.settings.boardEffects !== false);
  const view = evalBarView(whiteWin, mate);
  if (off) return <div className="cc-eval cc-eval--off" aria-hidden data-eval-off />;
  const whiteAtBottom = orientation === 'white';
  const numberAtBottom = (view.leader === 'white') === whiteAtBottom;
  const tight = view.text.length >= 4 && view.text.includes('M');
  return (
    <div className={effects ? 'cc-eval' : 'cc-eval cc-eval--still'} role="img" aria-label={view.label} title={view.label}>
      <div
        className="cc-eval-fill"
        style={{ height: `${view.white}%`, [whiteAtBottom ? 'top' : 'bottom']: 'auto' }}
      />
      <div className="cc-eval-mid" />
      {view.text && (
        <span
          className={`cc-eval-num ${view.leader === 'white' ? 'cc-eval-num--on-light' : 'cc-eval-num--on-dark'}${tight ? ' cc-eval-num--tight' : ''}`}
          style={numberAtBottom ? { bottom: 0 } : { top: 0 }}
        >
          {view.text}
        </span>
      )}
    </div>
  );
}

export default EvalBar;
