// "Resign this game?" Before he gives up a game against the bot the engine takes one look: when he still has a real chance,
// a calm line says so (four of his resignations came too early). Nothing is said about a lost game, and never which move.
import { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import type { Color } from '../../contracts/types';
import { EnginePool } from '../../core';
import { LOSS } from '../../eval';
import { Button, Modal } from '../kit';
import { turnOf } from './helpers';

const LOOK_NODES = 500_000;

export function ResignBox({ open, fen, color, onClose, onResign }: { open: boolean; fen: string; color: Color; onClose: () => void; onResign: () => void }) {
  /** The position the engine looked at, and whether he still has a real chance there. */
  const [seen, setSeen] = useState<{ fen: string; alive: boolean } | null>(null);
  useEffect(() => {
    if (!open) return;
    const pool = new EnginePool(1);
    let gone = false;
    pool.analyse(fen, { nodes: LOOK_NODES, multipv: 1 }).then(([best]) => {
      if (gone || !best) return;
      setSeen({ fen, alive: (turnOf(fen) === color ? best.win : 100 - best.win) >= LOSS.early });
    }, () => { /* no engine here: the box asks without the line */ });
    return () => { gone = true; pool.terminate(); };
  }, [open, fen, color]);
  const alive = seen?.fen === fen && seen.alive;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Resign this game?"
      actions={(
        <>
          <Button variant={alive ? 'primary' : 'secondary'} onClick={onClose}>Keep playing</Button>
          <Button variant="danger" icon={Flag} onClick={onResign}>Resign</Button>
        </>
      )}
    >
      {alive && <p className="cc-fade-in mb-2 text-[15px] text-ink" data-still-alive>The engine still gives you a real chance here.</p>}
      <p>If you resign, the bot wins this game.</p>
    </Modal>
  );
}
