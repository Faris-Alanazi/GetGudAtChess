// The box he talks to the coach in, the same one everywhere: under the lesson, on the Coach page, beside a game. One field, the
// microphone at its end, and the arrow before it once there is something to send. After a press on the microphone he talks hands-free: his
// words appear in the field, he can still correct them there, and they go off when he says "send", presses Enter or the arrow.
// His keys stay his: typing here never presses a button of the page, and Enter in the empty field is the page's gold button.
import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ArrowUp, AudioLines, Loader2, Mic as MicIcon } from 'lucide-react';
import { cx } from '../../ui/kit';
import { MAX_MESSAGE } from '../protocol';
import { EMPTY, heard, saying, shown, typed, type Box } from '../voice/box';
import type { Mic } from './useMic';

type On = Exclude<Mic['state'], 'off'>;
/** What the empty field says while he talks instead of typing. */
const WHILE: Record<On, string> = { starting: 'Opening the microphone…', listening: 'I’m listening…', thinking: 'One moment…', speaking: 'I’m speaking…' };
/** The line under it: what he can do now. */
const HINT: Record<On, string> = {
  starting: 'Allow the microphone if the browser asks.', listening: 'Say “send” when you’re done, “delete that” to take it back.',
  thinking: 'I listen again after my answer.', speaking: 'Press the microphone to stop me and talk.',
};

const ROUND = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full';
/** Enter right after a spoken "send" means the same once more, not the page's gold button. */
const TWICE_MS = 1500;
/** With nothing in the field these go to the board of the page, which steps through the moves. */
const FOR_THE_BOARD = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

export function TalkBox({ onSend, placeholder, mic, onEmpty, field, label = 'Your words to the coach', className }: {
  onSend: (text: string) => void;
  placeholder: string;
  /** Left out: this computer cannot turn speech into text (no ElevenLabs key), so there is no microphone. */
  mic?: Mic | null;
  /** Enter with nothing typed. */
  onEmpty?: () => void;
  field?: Ref<HTMLTextAreaElement>;
  label?: string;
  className?: string;
}) {
  const [box, setBox] = useState(EMPTY);
  const now = useRef(box);
  const put = (b: Box) => { now.current = b; setBox(b); };
  const sentAt = useRef(0);
  const go = (message: string) => { put(EMPTY); sentAt.current = Date.now(); onSend(message); };
  const latest = useRef({ put, go });
  latest.current = { put, go };

  const into = mic?.into;
  useEffect(() => into?.({
    live: (text) => latest.current.put(saying(now.current, text)),
    piece: (text) => {
      const r = heard(now.current, text);
      if (r.send === null) latest.current.put(r.box);
      else latest.current.go(r.send);
    },
  }), [into]);

  const text = shown(box), state = mic && mic.state !== 'off' ? mic.state : null;
  const own = useRef<HTMLTextAreaElement | null>(null);
  // as high as what he wrote, up to five lines; while he talks the newest words are in sight
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
    if (state) el.scrollTop = el.scrollHeight;
  }, [text, state]);

  const closing = useRef(false);
  async function send() {
    if (closing.current) return;
    const had = !!shown(now.current).trim(), before = sentAt.current;
    if (mic?.on) {
      // the sentence he is in the middle of goes along to its end
      closing.current = true;
      await mic.finish();
      closing.current = false;
      if (sentAt.current !== before) return; // and it ended with "send"
    }
    const message = shown(now.current).trim();
    if (message) go(message);
    else if (!had && Date.now() - before > TWICE_MS) onEmpty?.();
  }

  const filled = !!text.trim();
  return (
    <div className={className}>
      <form
        data-talk-box
        className={cx('flex items-end gap-1 rounded-[22px] border bg-bg py-1 pl-4 pr-1 transition-colors', state ? 'border-accent/70' : 'border-line focus-within:border-accent/70')}
        onSubmit={(e) => { e.preventDefault(); void send(); }}
      >
        <textarea
          ref={(el) => { own.current = el; if (typeof field === 'function') field(el); else if (field) field.current = el; }}
          rows={1}
          value={text}
          onChange={(e) => put(typed(e.target.value))}
          onKeyDown={(e) => {
            if (!text && FOR_THE_BOARD.includes(e.key)) return void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true }));
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void send();
          }}
          placeholder={state ? WHILE[state] : placeholder}
          aria-label={label}
          maxLength={MAX_MESSAGE}
          className="min-h-9 min-w-0 flex-1 resize-none bg-transparent py-[7px] text-[15px] leading-snug text-ink !outline-none placeholder:text-muted"
        />
        {(filled || !mic) && (
          <button type="submit" disabled={!filled} onMouseDown={(e) => e.preventDefault() /* the cursor stays in the field */} aria-label="Send" title="Send (Enter)"
            className={cx(ROUND, 'bg-accent text-deep hover:brightness-110 disabled:bg-raised disabled:text-muted')}>
            <ArrowUp size={18} strokeWidth={2.4} aria-hidden />
          </button>
        )}
        {mic && (
          <button type="button" aria-pressed={!!state} data-mic={mic.state}
            // with a keyboard Enter sends from now on, and does not press this button again
            onClick={() => { if (window.matchMedia('(pointer: fine)').matches) own.current?.focus(); mic.press(); }}
            aria-label={state === 'speaking' ? 'Stop the coach and talk' : state ? 'Stop listening' : 'Talk to the coach'}
            title={state === 'speaking' ? 'Stop the coach and talk' : state ? 'Stop listening' : 'Talk to the coach: press once, then talk as long as you like'}
            className={cx(ROUND, 'relative', state ? 'bg-accent/20 text-accent' : 'bg-raised text-ink hover:bg-line')}>
            <span ref={mic.ring} className={cx('pointer-events-none absolute inset-0 rounded-full bg-accent/20 transition-transform duration-75', state !== 'listening' && 'hidden')} aria-hidden />
            <span className="relative">
              {state === 'thinking' || state === 'starting' ? <Loader2 size={18} className="animate-spin" aria-hidden />
                : state === 'speaking' ? <AudioLines size={18} aria-hidden /> : <MicIcon size={18} aria-hidden />}
            </span>
          </button>
        )}
      </form>
      {state && <p className="mt-1.5 px-4 text-xs text-muted" role="status">{HINT[state]}</p>}
    </div>
  );
}
