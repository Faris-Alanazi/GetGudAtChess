// The talk with the coach as he sees it: what was said, the questions he can press, and the box to write or speak in. On a page it
// is a card as wide as the page (TalkCard.tsx); beside a board it is the lowest part of the panel.
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Volume2, VolumeX, X } from 'lucide-react';
import { MiniBoard } from '../../ui/bookmarks/MiniBoard';
import { cx } from '../../ui/kit';
import type { ShownPosition } from './chat';
import { Talk, THINKING, type TalkLine } from './Talk';
import { TalkBox } from './TalkBox';
import type { CoachChat } from './useCoachChat';

export interface Chip { label: string; go: () => void }

const CHIP = 'inline-flex min-h-9 items-center rounded-full border border-line bg-raised px-3 text-left text-sm hover:bg-line disabled:opacity-45';
const HEAD_ICON = 'flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink';

export function Conversation({ chat, place, title, hello, placeholder, chips, onClose, foot }: {
  chat: CoachChat;
  place: 'page' | 'panel';
  title: string;
  /** One line before anything is said. */
  hello?: ReactNode;
  placeholder: string;
  /** Questions to press instead of typing them. */
  chips: Chip[];
  onClose?: () => void;
  foot?: ReactNode;
}) {
  const page = place === 'page';
  const { lines, working, question, problem } = chat;

  // His question stays at the top of the talk while the answer grows under it, so he reads it from its beginning.
  const box = useRef<HTMLDivElement>(null);
  const last = lines.at(-1)?.id;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const his = [...el.querySelectorAll<HTMLElement>('[data-said="you"]')].at(-1);
    const top = his ? his.offsetTop - 8 : Infinity;
    el.scrollTo({ top: Math.min(top, el.scrollHeight - el.clientHeight), behavior: 'smooth' });
  }, [last, working, !!question]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown: TalkLine[] = lines.map((l) => ({
    key: l.id, who: l.who, text: l.text, aloud: chat.saying === l.id,
    ...(l.position ? { under: <Position p={l.position} /> } : {}),
    ...(l.who === 'coach' && l.draw && !page ? { onPick: () => chat.pick(l) } : {}),
  }));
  const thinking = working && (lines.at(-1)?.who === 'you' ? THINKING : '…');
  const started = lines.length > 0 || working;

  return (
    <div className={cx('flex min-h-0 flex-col', !page && 'flex-1')} data-conversation={place} data-coach-quiet={started ? undefined : ''}>
      <header className={cx('flex shrink-0 items-center gap-1', page ? 'mb-2' : 'px-3 pb-1 pt-2')}>
        <h2 className={cx('flex min-w-0 items-center gap-2 font-semibold', page ? 'text-lg' : 'text-[15px]')}>
          <GraduationCap size={page ? 20 : 16} className={cx('shrink-0', page ? 'text-muted' : 'text-accent')} aria-hidden /> <span className="truncate">{title}</span>
        </h2>
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          {started && !working && <button type="button" onClick={chat.fresh} className="h-8 rounded-lg px-2 text-sm text-muted hover:bg-raised hover:text-ink">New talk</button>}
          {chat.canSpeak && (
            <button type="button" className={HEAD_ICON} aria-pressed={chat.speak} onClick={() => chat.setSpeak(!chat.speak)}
              aria-label="The coach speaks" title={chat.speak ? 'The coach speaks his answers. Press to turn his voice off.' : 'Let the coach speak his answers'}>
              {chat.speak ? <Volume2 size={17} aria-hidden /> : <VolumeX size={17} aria-hidden />}
            </button>
          )}
          {onClose && <button type="button" className={HEAD_ICON} onClick={onClose} aria-label="Close the talk" title="Close"><X size={17} aria-hidden /></button>}
        </span>
      </header>

      {started ? (
        <div ref={box} className={cx('relative overflow-y-auto', page ? 'max-h-[48vh] pb-3 pr-1' : 'min-h-0 flex-1 px-3 pb-2')} aria-label="What was said">
          <Talk lines={shown} waiting={thinking} wide={page} />
        </div>
      ) : hello && <div className={cx('text-sm text-muted', page ? 'mb-3' : 'px-3 pb-2')}>{hello}</div>}

      <div className={cx('shrink-0 space-y-2', !page && 'px-3 pb-2.5 pt-1')}>
        {question && (
          <div className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-[15px]" data-coach-question>
            <p className="font-medium">{question.question}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
              {question.kind === 'safe' ? (
                <>
                  <button type="button" className={CHIP} disabled={working} onClick={() => chat.answerSafe(true)}>Yes, it is safe</button>
                  <button type="button" className={CHIP} disabled={working} onClick={() => chat.answerSafe(false)}>No, it is not</button>
                </>
              ) : (
                <span className="mr-auto text-muted">{question.kind === 'best_move' ? 'Play it on the board, or say it.' : 'Move the piece that makes the threat, as if it were their turn. Or say it.'}</span>
              )}
              <button type="button" className={CHIP} disabled={working} onClick={chat.giveUp}>Show me</button>
            </div>
          </div>
        )}
        {problem && (
          <p className="text-sm text-bad" role="alert">
            {problem.text}{' '}
            {problem.again && <button type="button" onClick={problem.again} className="font-medium text-accent hover:underline">Try again</button>}
          </p>
        )}
        {chips.length > 0 && !question && !working && (
          <div className="flex flex-wrap gap-1.5" data-chips>
            {chips.map((c) => <button key={c.label} type="button" className={CHIP} onClick={c.go}>{c.label}</button>)}
          </div>
        )}
        <TalkBox onSend={chat.say} placeholder={question ? 'Your answer, or ask me something…' : placeholder} mic={chat.mic} />
        {foot}
      </div>
    </div>
  );
}

/** A position under the words: a small board, and the way to the big one. */
function Position({ p }: { p: ShownPosition }) {
  const to = p.gameId ? `/games/${p.gameId}${p.ply !== undefined ? `?ply=${p.ply}` : ''}` : `/board?fen=${encodeURIComponent(p.fen)}`;
  return (
    <Link to={to} title={p.gameId ? 'Open the game at this move' : 'Open it on the analysis board'} className="inline-flex flex-col gap-1 rounded-xl border border-line p-2 hover:bg-raised">
      <MiniBoard fen={p.fen} orientation={p.color} size={224} />
      <span className="text-sm text-accent">{p.gameId ? 'Open the game here' : 'Open on the analysis board'}</span>
    </Link>
  );
}
