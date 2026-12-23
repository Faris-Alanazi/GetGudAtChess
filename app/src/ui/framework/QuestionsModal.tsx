// The three questions and Safe?, in a small window. Opened from the Train page's tile and from the side menu, so
// they are one click away on every page, in the middle of a game too.
import { ShieldCheck } from 'lucide-react';
import { SAFE_QUESTION, SAFE_WHY } from '../../framework/lines';
import { Modal } from '../kit';
import { FrameworkList } from './Framework';

export const QUESTIONS_TITLE = 'The three questions';

export function QuestionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={QUESTIONS_TITLE}>
      <div className="text-ink">
        <FrameworkList />
      </div>
      {/* Safe? is not a fourth question: it is the Threat? question asked about my own move */}
      <p className="mt-3 flex items-start gap-1.5 text-sm text-ink">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden /> {SAFE_QUESTION}
      </p>
      <p className="mt-1 pl-[22px] text-xs text-muted">{SAFE_WHY}</p>
    </Modal>
  );
}
