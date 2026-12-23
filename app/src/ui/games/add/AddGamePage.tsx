// Add a game (/games/add): a game played somewhere else, added by hand. Paste the moves here (a full PGN or just the
// moves), or play them on a board (/games/add/board). Then the details: your side and the result are required. The game
// is saved in My games labelled "Added by hand", and the engine reviews it at once like every other game (never the coach).
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ClipboardPaste, Grid3x3, Save } from 'lucide-react';
import { useApp } from '../../../store/useApp';
import { reviewSoon } from '../../analyse/reviewSoon';
import { Button, Card, Page, Segmented } from '../../kit';
import { GameDetails, useDetails } from './GameDetails';
import { detailsOf, manualRecord, type GameFacts } from './manualGame';
import { EMPTY_MESSAGE, readPastedGame } from './readPasted';

type Way = 'paste' | 'board';

export default function AddGamePage() {
  const navigate = useNavigate();
  const username = useApp((s) => s.settings.username);
  const addGames = useApp((s) => s.addGames);
  const [text, setText] = useState('');
  const read = useMemo(() => (text.trim() ? readPastedGame(text) : null), [text]);
  const game = read?.ok ? read.game : null;
  const facts = useMemo<GameFacts>(
    () => (game ? { white: game.white, black: game.black, result: game.result, date: game.date, timeControl: game.timeControl } : {}),
    [game],
  );
  const { draft, set } = useDetails(facts, username);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const details = detailsOf(draft);

  async function save() {
    setTried(true);
    setProblem(null);
    if (!game || typeof details === 'string') return;
    setSaving(true);
    try {
      const rec = manualRecord(
        { startFen: game.startFen, moves: game.moves.map((m) => ({ san: m.san, clock: m.clock })), timeControl: game.timeControl, ended: game.ended },
        details,
        { now: Date.now(), playerName: username.trim() || 'You' },
      );
      await addGames([rec]);
      reviewSoon([rec.id]);
      navigate(`/games/${encodeURIComponent(rec.id)}`);
    } catch (e) {
      setProblem(`The game could not be saved. ${e instanceof Error ? e.message : ''}`.trim());
      setSaving(false);
    }
  }

  const plies = game?.moves.length ?? 0;
  const full = Math.ceil(plies / 2);
  return (
    <Page title="Add a game" subtitle="A game you played somewhere else. It is saved in My games and checked by the engine." back={{ to: '/games', label: 'My games' }}>
      <Segmented<Way>
        label="How to add it"
        value="paste"
        onChange={(v) => v === 'board' && navigate('/games/add/board')}
        options={[
          { value: 'paste', label: 'Paste the moves', icon: ClipboardPaste },
          { value: 'board', label: 'Play the moves on a board', icon: Grid3x3 },
        ]}
      />
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="The moves" icon={ClipboardPaste}>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Paste the whole game (PGN) or just the moves.</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={12}
              spellCheck={false}
              placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'}
              className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm"
              data-paste
            />
          </label>
          <div className="mt-2 min-h-6 text-sm" aria-live="polite" data-read>
            {read && !read.ok && <p className="text-bad">{read.message}</p>}
            {game && (
              <p className="flex items-center gap-1.5 text-good">
                <CheckCircle2 size={15} aria-hidden /> {full} move{full === 1 ? '' : 's'} read{game.result ? `, result ${game.result}` : ''}.
              </p>
            )}
            {!read && tried && <p className="text-bad">{EMPTY_MESSAGE}</p>}
          </div>
        </Card>
        <Card title="Details">
          <GameDetails value={draft} onChange={set} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={Save} onClick={() => void save()} disabled={saving}>Save this game</Button>
            {tried && typeof details === 'string' && <p className="text-sm text-bad">{details}</p>}
            {problem && <p className="text-sm text-bad">{problem}</p>}
          </div>
          <p className="mt-3 text-xs text-muted">
            No moves written down? <Link to="/games/add/board" className="underline">Play them on a board</Link> instead.
          </p>
        </Card>
      </div>
    </Page>
  );
}
