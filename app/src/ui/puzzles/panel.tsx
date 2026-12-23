// What the session's panel says about one item: the question, and in its place the verdict; under it what is asked, and
// once the answer is out what it does, the question that finds it, and what he played in his game. Everything once, in one
// part. The buttons he can press are in the bar at the bottom (askBar).
import type { ReactNode } from 'react';
import { Eye, Lightbulb, RotateCcw, ShieldAlert, ShieldCheck, Check, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { sanToWords } from '../../coach/protocol';
import type { VisionLook } from '../../contracts/types';
import { LOOK_NAMES } from '../../eval';
import { FRAMEWORK, SAFE_QUESTION, type Finder } from '../../framework/lines';
import type { TrainerItem } from '../../trainer/types';
import { ARROW_COLOR } from '../board/Board';
import { PANEL_BAR } from '../frame/SidePanel';
import { DOT, useFrameworkShown } from '../framework/Framework';
import { ShieldTag } from '../framework/ShieldTag';
import { Badge, Segmented, cx } from '../kit';
import { LookAnswer } from '../train/vision/LookAnswer';
import { looksOn, moveOf, moveTitle, roundClean } from '../train/vision/round';
import { gameLink } from './address';
import type { FindPlay } from './find';
import { isOver, type Act, type LookPlay, type Play } from './play';
import type { SafePlay } from './safe';
import { finderOfPlay, type Sight } from './shown';
import { answerWords, badgesOf, headlineOf, storyOf } from './words';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const TONE = { good: 'text-good', bad: 'text-bad', plain: 'text-ink', ask: 'text-ink' } as const;

/** The question, and in the same place the verdict. */
export function Headline({ play, sight }: { play: Play; sight: Sight }) {
  const { tone, text } = headlineOf(play, sight.look);
  const Icon = tone === 'good' ? Check : tone === 'bad' ? X : null;
  // board vision with several looks: some of their questions take two lines, so there is room for two from the start
  const tall = play.kind === 'look' && looksOn(play.round).length > 1;
  return (
    <p className={cx('flex items-center gap-2 text-base font-semibold', tall ? 'min-h-12' : 'min-h-6', TONE[tone])} aria-live="polite" data-headline={tone}>
      {Icon && <Icon size={18} className="shrink-0" aria-hidden />} {text}
    </p>
  );
}

/**
 * The bar while he still has to answer. Find the move: a hint, or the answer (`helps`; a rush has neither, so no bar).
 * "Safe or not?": the two answers. Board vision: his taps away, and `check`, the gold button.
 */
export function askBar(play: Play, helps: boolean, onAct: (a: Act) => void, check: ReactNode): ReactNode {
  if (play.kind === 'look') {
    return (
      <>
        {play.round.phase !== 'checked' && <button type="button" className={PANEL_BAR} disabled={!play.round.picked.length} onClick={() => onAct({ type: 'clear' })} title="Esc"><RotateCcw size={15} aria-hidden /> Reset</button>}
        {check}
      </>
    );
  }
  if (play.kind === 'safe') {
    return play.phase === 'ask' ? (
      <>
        <button type="button" className={cx(PANEL_BAR, 'h-11! text-base!')} onClick={() => onAct({ type: 'say', safe: true })} title="Key 1"><ShieldCheck size={18} aria-hidden /> Safe</button>
        <button type="button" className={cx(PANEL_BAR, 'h-11! text-base!')} onClick={() => onAct({ type: 'say', safe: false })} title="Key 2"><ShieldAlert size={18} aria-hidden /> Not safe</button>
      </>
    ) : <button type="button" className={PANEL_BAR} disabled={play.phase !== 'reply'} onClick={() => onAct({ type: 'show' })} title="Shows their answer (A)"><Eye size={15} aria-hidden /> Show me</button>;
  }
  if (!helps) return undefined;
  const can = play.phase === 'solve';
  return (
    <>
      <button type="button" className={PANEL_BAR} disabled={!can || play.hint} onClick={() => onAct({ type: 'hint' })} title="Lights the piece that moves (H)"><Lightbulb size={15} aria-hidden /> Hint</button>
      <button type="button" className={PANEL_BAR} disabled={!can} onClick={() => onAct({ type: 'show' })} title="Shows the best move (A)"><Eye size={15} aria-hidden /> Show the answer</button>
    </>
  );
}

/** "Safe or not?": the move in words with the colour of its arrow, and what to ask. */
export function SafeAsk({ play }: { play: SafePlay }) {
  return (
    <div data-safe-ask>
      <SafeMove play={play} />
      {play.phase === 'ask' && <p className="mt-1.5 text-sm text-muted">{SAFE_QUESTION}</p>}
    </div>
  );
}
function SafeMove({ play }: { play: SafePlay }) {
  return (
    <p className="mt-1 flex items-center gap-2 text-[15px]">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ARROW_COLOR.yellow }} aria-hidden /> {capital(sanToWords(play.round.san))}
    </p>
  );
}

/** Find the move and "Safe or not?", once the answer is out: what it does, then the question that finds it and its kind. `pv`: the engine's saved line. */
export function AnswerPart({ item, play, pv }: { item: TrainerItem; play: FindPlay | SafePlay; pv?: string[] }) {
  const badges = badgesOf(item);
  const [withList] = useFrameworkShown();
  const finder = withList ? finderOfPlay(play) : null;
  const [what, ...more] = answerWords(play, pv);
  return (
    <div className="cc-fade-in" data-answer>
      {play.kind === 'safe' && <SafeMove play={play} />}
      {what && <p className="mt-1 text-[15px]">{what} <span className="text-muted">{more.join(' ')}</span></p>}
      {(finder || badges.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {finder && <FoundBy finder={finder} />}
          {badges.map((b) => <Badge key={b}>{b}</Badge>)}
        </div>
      )}
    </div>
  );
}

/** Of the list "Before every move", the one question that finds this move, with what the move shows (check, take, attack). */
function FoundBy({ finder }: { finder: Finder }) {
  const line = FRAMEWORK.find((l) => l.id === finder.line)!;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised py-0.5 pl-1 pr-2.5 text-xs" title={`The question that finds it: ${line.question}`} data-found-by>
      <span className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-deep" style={{ background: DOT[line.tone] }} aria-hidden>{line.n}</span>
      <span className="font-semibold">{line.name}</span>
      {finder.words.length > 0 && <span>{finder.words.join(', ')}</span>}
      {finder.safe && <ShieldTag tone={line.tone} />}
    </span>
  );
}

const LOOK_TAB: Record<VisionLook, string> = { attacks: LOOK_NAMES.attacks.short, danger: LOOK_NAMES.danger.short, protection: LOOK_NAMES.protection.short };

/** Board vision: the move and what to tap, then every piece with its reason. Once all looks are done, any of them can be put back on the board. */
export function LookPart({ play, sight, onSight }: { play: LookPlay; sight: Sight; onSight: (s: Sight) => void }) {
  const r = play.round;
  const m = moveOf(r);
  const all = looksOn(r);
  const over = isOver(play);
  const move = (
    <div className="mt-1 flex items-center justify-between gap-2">
      <p className="text-[15px]">{moveTitle(m)}</p>
      {all.length > 1 && !over && <Badge>Look {r.j + 1} of {all.length}</Badge>}
    </div>
  );
  if (r.phase !== 'checked') {
    return (
      <div data-look-ask>
        {move}
        <p className="mt-1.5 text-sm text-muted">{LOOK_NAMES[all[r.j]].hint}</p>
        {m.dangerSkip && r.looks.includes('danger') && r.j === 0 && <p className="mt-1.5 text-sm text-muted">{m.dangerSkip}</p>}
        <p className="mt-1.5 text-sm text-muted">Tap the pieces, then Enter. Nothing to find: just Enter.</p>
      </div>
    );
  }
  const at = over ? sight.look ?? all.length - 1 : r.j;
  return (
    <div data-look-done>
      {move}
      {over && all.length > 1 && (
        <Segmented wide className="my-2" label="Which look the board shows" value={at} onChange={(look) => onSight({ look })}
          options={all.map((l, i) => ({ value: i, label: LOOK_TAB[l], icon: roundClean(r.results.slice(i, i + 1)) ? Check : X }))} />
      )}
      <p className="mt-1.5 text-sm text-muted">{LOOK_NAMES[all[at]].question}</p>
      <LookAnswer key={at} picture={m.picture} checked={r.results[at]} viewer={r.stretch.viewer} verdict={false} />
    </div>
  );
}

const LINK = 'whitespace-nowrap text-accent hover:underline';

/** Once the answer is out, for a position from one of his games: what he played there and what came of it (on the board
 *  too, if he wants to see it), and the way to that moment of the game. */
export function GamePart({ item, play, sight, onSight }: { item: TrainerItem; play: Play; sight: Sight; onSight: (s: Sight) => void }) {
  const to = gameLink(item);
  if (!to) return null;
  const story = storyOf(item, play);
  return (
    <p className="cc-fade-in mt-2 text-sm text-muted" data-game-part>
      {story.length > 0 && `${story.join(' ')} `}
      {item.kind === 'puzzle' && story.length > 0 && (
        <>
          <button type="button" className={LINK} onClick={() => onSight({ inGame: !sight.inGame })} data-in-game={!!sight.inGame}>{sight.inGame ? 'Back to the best move' : 'Show it on the board'}</button>
          <span aria-hidden> · </span>
        </>
      )}
      <Link to={to} target="_blank" title="Opens beside this one, so your session stays" className={LINK}>See the game</Link>
    </p>
  );
}
