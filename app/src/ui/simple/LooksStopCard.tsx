// Play, with the colours on: the player's move left a piece of the player's that they can take and come out ahead
// (the dashed red ring: Safe?), so the bot waits and this card says what. "Take it back" is the main button.
import { Play, ShieldAlert, Undo2 } from 'lucide-react';
import type { LookMark } from '../../simple/looks';
import { Button, Card } from '../kit';
import { LooksList } from './LooksToggle';

export function LooksStopCard({ marks, onTakeBack, onPlayOn }: { marks: LookMark[]; onTakeBack: () => void; onPlayOn: () => void }) {
  return (
    <Card className="cc-fade-in border-warn/60">
      <p className="text-lg font-semibold text-warn">Before the bot answers</p>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
        <ShieldAlert size={14} className="shrink-0 text-bad" aria-hidden /> Safe? After your move, this can be taken:
      </p>
      <LooksList className="mt-2" marks={marks} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="primary" icon={Undo2} onClick={onTakeBack}>Take it back</Button>
        <Button icon={Play} onClick={onPlayOn}>Play it anyway</Button>
      </div>
    </Card>
  );
}
