import { EngineSection } from './EngineSection';
import { readEngineSettings } from '../../engine/settings';
import { loadBench } from '../../engine/bench';
import { gameStats } from '../../engine/estimate';
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CloudDownload, Eye, Palette, RotateCcw, Sparkles, User,
} from 'lucide-react';
import type { Settings } from '../../contracts/types';
import { localProfileName, syncChessCom } from '../../store/chesscom';
import { useApp } from '../../store/useApp';
import { Board } from '../board/Board';
import { MARK_ORDER, infoOf } from '../board/labels';
import { MarkGlyph } from '../board/MarkGlyph';
import { BOARD_THEMES, PIECE_SETS } from '../board/themes';
import { Button, Card, Page, Segmented, Toggle, cx } from '../kit';
import CoachSettings from '../../coach/CoachSettings';
import { KeysCard } from './KeysCard';
import { DataCard } from './DataCard';
import { SoundSettings } from './SoundSettings';
import { GoalList } from '../goal/GoalList';

const PREVIEW_START = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

export default function SettingsPage() {
  const settings = useApp((s) => s.settings);
  const gameCount = useApp((s) => s.games.length);
  const saveSettings = useApp((s) => s.saveSettings);
  const save = (p: Partial<Settings>) => void saveSettings(p);
  const allGames = useApp((s) => s.games);
  const allAnalyses = useApp((s) => s.analyses);
  const engineStats = useMemo(() => gameStats(allGames, allAnalyses), [allGames, allAnalyses]);

  // ----- account and sync -----
  const [username, setUsername] = useState(settings.username);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    if (!settings.username) void localProfileName().then((n) => n && setUsername((u) => u || n));
  }, [settings.username]);

  async function sync() {
    setSyncing(true);
    setSyncError(false);
    try {
      await syncChessCom(username, setSyncMsg);
    } catch (e) {
      setSyncError(true);
      setSyncMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(false);
    }
  }

  // ----- preview board -----
  const [previewFen, setPreviewFen] = useState(PREVIEW_START);
  const [previewLast, setPreviewLast] = useState<[string, string] | undefined>(['g1', 'f3']);
  function previewMove(from: string, to: string, promotion?: string) {
    try {
      const c = new Chess(previewFen);
      c.move({ from, to, promotion });
      setPreviewFen(c.fen());
      setPreviewLast([from, to]);
    } catch {
      /* illegal: the board puts the piece back */
    }
  }

  // the coach's cards load what the coach knows once: after "Delete everything" they load it again
  const [wipes, setWipes] = useState(0);
  // a key saved in the Keys card: the coach card reads its status again (a new voice key brings the voices)
  const [keyEdits, setKeyEdits] = useState(0);

  const lastSync = settings.lastSyncAt ? new Date(settings.lastSyncAt).toLocaleString() : null;

  return (
    <Page title="Settings">
      <Card title="chess.com account" icon={User}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="mb-1 block text-xs text-muted">chess.com username</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Your username"
              autoComplete="off"
              spellCheck={false}
              className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm outline-none focus:border-info"
            />
          </label>
          <Button variant="primary" icon={CloudDownload} onClick={sync} disabled={syncing || (!username.trim() && !settings.username)}>
            {syncing ? 'Working…' : gameCount ? 'Check for new games' : 'Bring in my games'}
          </Button>
        </div>
        <p className={cx('mt-2 min-h-5 text-xs', syncError ? 'text-bad' : 'text-muted')} aria-live="polite">
          {syncMsg || (gameCount ? `${gameCount} games${lastSync ? ` · checked ${lastSync}` : ''}` : 'Your public games are read from chess.com.')}
        </p>
        <div className="mt-4 border-t border-line/60 pt-4">
          <p className="mb-3 text-sm font-medium">Your goals</p>
          <GoalList />
        </div>
      </Card>

      <Card title="Board and pieces" icon={Palette}>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-xs text-muted">Board</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BOARD_THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => save({ boardTheme: t.id })}
                    aria-pressed={settings.boardTheme === t.id}
                    className={cx(
                      'flex min-h-11 items-center gap-2 rounded-xl border px-2 py-2 text-left text-sm transition-colors',
                      settings.boardTheme === t.id ? 'border-accent bg-accent/10' : 'border-line hover:bg-raised',
                    )}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-md"
                      style={{
                        backgroundColor: t.light,
                        backgroundImage: `conic-gradient(${t.dark} 0 90deg, transparent 0 180deg, ${t.dark} 0 270deg, transparent 0)`,
                        backgroundSize: '50% 50%',
                      }}
                    />
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs text-muted">Pieces</p>
              <Segmented value={settings.pieceSet} onChange={(v) => save({ pieceSet: v })} options={PIECE_SETS.map((p) => ({ value: p.id, label: p.name }))} label="Pieces" />
            </div>
            <SoundSettings />
            <div>
              <p className="mb-2 text-xs text-muted">Piece speed</p>
              <Segmented<number>
                label="Piece speed"
                value={settings.animationMs}
                onChange={(v) => save({ animationMs: v })}
                options={[
                  { value: 0, label: 'Instant' },
                  { value: 120, label: 'Fast' },
                  { value: 200, label: 'Normal' },
                  { value: 350, label: 'Slow' },
                ]}
              />
            </div>
            {/* Square names are not here: the board's own tool column switches them. */}
            <div className="divide-y divide-line/60">
              <Toggle checked={settings.showCoordinates} onChange={(v) => save({ showCoordinates: v })} label="Letters and numbers on the edge" />
              <Toggle checked={settings.showLegalMoves} onChange={(v) => save({ showLegalMoves: v })} label="Show where a piece can go" />
              <Toggle checked={settings.boardEffects !== false} onChange={(v) => save({ boardEffects: v })} label="Board effects" />
            </div>
          </div>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs text-muted"><Eye size={14} aria-hidden /> Try a move</p>
            <Board fen={previewFen} lastMove={previewLast} movable="both" onMove={previewMove} />
            <Button className="mt-2" size="sm" variant="ghost" icon={RotateCcw} onClick={() => { setPreviewFen(PREVIEW_START); setPreviewLast(['g1', 'f3']); }}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      <EngineSection
        value={readEngineSettings(settings)}
        onChange={(p) => save(p)}
        bench={loadBench(localStorage, readEngineSettings(settings).engine)}
        stats={engineStats}
      >
        <Toggle
          checked={settings.analyseOnThisDevice}
          onChange={(v) => save({ analyseOnThisDevice: v })}
          label="Analyse games on this computer"
        />
      </EngineSection>

      <CoachSettings key={`coach-settings-${wipes}-${keyEdits}`} />

      <KeysCard key={`keys-${wipes}`} onSaved={() => setKeyEdits((n) => n + 1)} />

      <Card title="What the move marks mean" icon={Sparkles}>
        <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
          {MARK_ORDER.map((k) => {
            const m = infoOf(k);
            return (
              <li key={k} className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black"
                  style={{ background: m.color, color: m.fg }}
                >
                  <MarkGlyph info={m} size={13} />
                </span>
                <span className="min-w-0 text-sm">
                  <b>{m.name}</b>
                  <span className="block text-xs text-muted">{m.help}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <DataCard
        onWiped={(ok) => {
          if (ok) {
            setUsername('');
            setSyncMsg('');
          }
          // part of it may be gone even when it failed: the coach's cards load again either way
          setWipes((n) => n + 1);
        }}
      />
    </Page>
  );
}
