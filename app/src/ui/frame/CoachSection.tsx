// The coach at the bottom of the panel beside the board (a game, the analysis board): one closed line until he opens it, then the
// talk (coach/talk). The talk is only put on the page while it is open, so a closed one asks the server nothing.
import type { ReactNode } from 'react';
import { ChevronUp, GraduationCap } from 'lucide-react';
import { cx } from '../kit';

export function CoachSection({ open, onOpen, children }: { open: boolean; onOpen: () => void; children: ReactNode }) {
  return (
    <div data-coach-section className={cx('flex flex-col border-t border-line', open ? 'min-h-[300px] flex-[1.2] has-[[data-coach-quiet]]:min-h-0 has-[[data-coach-quiet]]:flex-none' : 'shrink-0')}>
      {!open && (
        <button type="button" aria-expanded={false} onClick={onOpen}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[15px] font-semibold hover:bg-raised">
          <GraduationCap size={16} className="text-accent" aria-hidden /> Ask the coach <ChevronUp size={16} className="ml-auto text-muted" aria-hidden />
        </button>
      )}
      {open && <div data-coach-body className="flex min-h-0 flex-1 flex-col">{children}</div>}
    </div>
  );
}
