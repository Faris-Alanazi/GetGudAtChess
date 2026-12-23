// The box he talks to the coach in, the same one everywhere: under the lesson, on the Coach page, beside a game. One field and one
// round button: the microphone while the field is empty, the arrow once something is typed. His keys stay his: typing here
// never presses a button of the page, and Enter in the empty field is the page's gold button.
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ArrowUp, AudioLines, Loader2, Mic as MicIcon } from 'lucide-react';
import { cx } from '../../ui/kit';
import type { Mic } from './useMic';

/** What the empty field says while he talks instead of typing. */
const WHILE: Partial<Record<Mic['state'], string>> = {
  starting: 'Opening the microphone…', listening: 'I’m listening. Just talk…', thinking: 'One moment…', speaking: 'Press the button to stop me…',
};
const TIP: Partial<Record<Mic['state'], string>> = {
  listening: 'Stop listening', thinking: 'Stop listening', starting: 'Stop listening', speaking: 'Stop the coach and talk',
};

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
  const [text, setText] = useState('');
  const own = useRef<HTMLTextAreaElement | null>(null);
  // as high as what he wrote, up to five lines
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [text]);

  function send() {
    const t = text.trim();
    if (!t) return onEmpty?.();
    setText('');
    onSend(t);
  }
  const typed = !!text.trim();
  const talking = !!mic?.on;
  return (
    <form
      data-talk-box
      className={cx('flex items-end gap-1 rounded-[22px] border bg-bg py-1 pl-4 pr-1 transition-colors', talking ? 'border-accent/70' : 'border-line focus-within:border-accent/70', className)}
      onSubmit={(e) => { e.preventDefault(); send(); }}
    >
      <textarea
        ref={(el) => { own.current = el; if (typeof field === 'function') field(el); else if (field) field.current = el; }}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          send();
        }}
        placeholder={(talking && WHILE[mic!.state]) || placeholder}
        aria-label={label}
        maxLength={1000}
        className="min-h-9 min-w-0 flex-1 resize-none bg-transparent py-[7px] text-[15px] leading-snug text-ink !outline-none placeholder:text-muted"
      />
      {typed || !mic ? (
        <button type="submit" disabled={!typed} aria-label="Send" title="Send (Enter)"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-deep hover:brightness-110 disabled:bg-raised disabled:text-muted">
          <ArrowUp size={18} strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={mic.press} aria-pressed={talking} aria-label={talking ? TIP[mic.state] : 'Talk to the coach'} title={talking ? TIP[mic.state] : 'Talk to the coach: press once, then just speak'}
          data-mic={mic.state}
          className={cx('relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full', talking ? 'bg-accent text-deep' : 'bg-raised text-ink hover:bg-line')}>
          <span ref={mic.ring} className={cx('pointer-events-none absolute inset-0 rounded-full bg-accent/35 transition-transform duration-75', mic.state !== 'listening' && 'hidden')} aria-hidden />
          <span className="relative">
            {mic.state === 'thinking' || mic.state === 'starting' ? <Loader2 size={18} className="animate-spin" aria-hidden />
              : mic.state === 'speaking' ? <AudioLines size={18} aria-hidden /> : <MicIcon size={18} aria-hidden />}
          </span>
        </button>
      )}
    </form>
  );
}
