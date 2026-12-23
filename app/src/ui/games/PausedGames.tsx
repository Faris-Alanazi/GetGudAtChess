// The "Paused" section at the top of My games: games against the bot that are not over (saved after every move,
// ui/play/paused.ts). Continue opens one exactly as it was; Resign ends it as a loss, saved in the list and reviewed
// by the engine (never the coach); Delete throws it away. Both ask first.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flag, Pause, Play, Trash2 } from 'lucide-react';
import { useApp } from '../../store/useApp';
import { reviewSoon } from '../analyse/reviewSoon';
import { pausedRow, resignedRecord, type PausedGame } from '../play/paused';
import { Badge, Button, Card, Modal } from '../kit';

type Ask = { what: 'resign' | 'delete'; game: PausedGame };

export function PausedGames() {
  const paused = useApp((s) => s.paused);
  const username = useApp((s) => s.settings.username);
  const addGames = useApp((s) => s.addGames);
  const removePaused = useApp((s) => s.removePaused);
  const navigate = useNavigate();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!paused.length) return null;
  const t = Date.now();

  async function answer(a: Ask) {
    setBusy(true);
    setProblem(null);
    let lossSaved = false;
    try {
      if (a.what === 'resign') {
        // a loss by resignation, now; then the engine reviews it like any finished game
        const rec = resignedRecord(a.game, Date.now(), username.trim() || 'You');
        await addGames([rec]);
        lossSaved = true;
        reviewSoon([rec.id]);
        await removePaused(a.game.id, 'over');
      } else {
        await removePaused(a.game.id);
      }
      setAsk(null);
    } catch (e) {
      // the loss may be saved already: then only its paused copy is left (a second Resign saves no second loss)
      if (lossSaved) setProblem('The loss is saved, but its paused copy could not be removed. If it shows again, delete it.');
      else setProblem(`${a.what === 'resign' ? 'The game could not be resigned.' : 'The game could not be deleted.'} ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-paused-games>
      <Card title="Paused" icon={Pause}>
        <p className="-mt-1 mb-2 text-sm text-muted">Games you left in the middle. They wait here exactly as you left them, clocks too.</p>
        <ul className="divide-y divide-line/60">
          {paused.map((p, k) => {
            const row = pausedRow(p, t);
            return (
              <li key={p.id} data-paused={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{row.against}</span>
                    {row.kind && <Badge>{row.kind}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{row.side} · {row.moves} · last played {row.when}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {/* one gold button on the page: the game he played last */}
                  <Button size="sm" variant={k === 0 ? 'primary' : 'secondary'} icon={Play} onClick={() => navigate(`/play?resume=${encodeURIComponent(p.id)}`)}>
                    Continue
                  </Button>
                  <Button size="sm" icon={Flag} onClick={() => { setProblem(null); setAsk({ what: 'resign', game: p }); }}>Resign</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => { setProblem(null); setAsk({ what: 'delete', game: p }); }}>Delete</Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Modal
        open={!!ask}
        onClose={() => !busy && setAsk(null)}
        title={ask?.what === 'resign' ? 'Resign this game?' : 'Delete this game?'}
        actions={ask && (
          <>
            <Button onClick={() => setAsk(null)} disabled={busy}>Keep it</Button>
            <Button variant="danger" icon={ask.what === 'resign' ? Flag : Trash2} disabled={busy} onClick={() => void answer(ask)}>
              {ask.what === 'resign' ? 'Resign' : 'Delete'}
            </Button>
          </>
        )}
      >
        {ask?.what === 'resign' ? 'It counts as a loss.' : 'This cannot be undone.'}
        {problem && <p className="mt-2 text-sm text-bad">{problem}</p>}
      </Modal>
    </div>
  );
}
