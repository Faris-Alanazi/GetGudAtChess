// "Explain my evaluation": one button as wide as the page, at the bottom of the Progress page, outside every card.
// It opens the talk with the coach in its place: he explains the numbers of the page, and answers whatever is asked next.
import { useEffect, useRef, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { TalkCard } from './TalkCard';

export function AskCoach() {
  const [open, setOpen] = useState(false);
  const here = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => here.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 700);
    return () => window.clearTimeout(t);
  }, [open]);
  if (open) return <div ref={here} className="scroll-mb-6"><TalkCard explain /></div>;
  return (
    <button type="button" data-ask-coach onClick={() => setOpen(true)}
      className="flex min-h-16 w-full items-center justify-center gap-3 rounded-[16px] border border-accent/50 bg-accent/10 px-4 text-left transition-colors hover:bg-accent/20">
      <GraduationCap size={24} className="shrink-0 text-accent" aria-hidden />
      <span>
        <span className="block font-semibold">Explain my evaluation</span>
        <span className="block text-sm text-muted">The coach tells you what these numbers mean. Then ask him anything.</span>
      </span>
    </button>
  );
}
