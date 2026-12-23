// The pieces of the review page's right panel: the three question rows, the engine box with its ⚙ settings, the
// ⋯ menu and the colour key. The page (GameView.tsx) decides what goes in them.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw, Settings2 } from 'lucide-react';
import type { EngineLine } from '../../../contracts/types';
import { formatDuration } from '../../../engine/estimate';
import { ENGINE_BUILDS, type EngineKind } from '../../../engine/files';
import { lineScore, linePreview } from '../../../engine/lineText';
import { GRADING_LINES, STRENGTHS, STRENGTH_LABEL, budgetsFor, parseStamp, stampFor, type EngineChoice, type GradingLines, type Strength } from '../../../engine/presets';
import { BOARD_TIMES, readEngineSettings } from '../../../engine/settings';
import { FRAMEWORK, LINE_COLOR, type LineId } from '../../../framework/lines';
import { useApp } from '../../../store/useApp';
import { cx } from '../../kit';
import { ESTIMATE_FROM, GRADING_LINES_LABEL, estimatePositions, linesWords } from '../../analyse/runSettings';
import { useRun, workerCount } from '../../analyse/runStore';
import { PANEL_PART } from '../../frame/SidePanel';
import type { QuestionRow } from './rows';

/** Chess moves in a sentence are shown in bold (Qd8#, exd5, O-O). */
const SAN = /((?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?)(?![a-z0-9])/g;
export function WithMoves({ text }: { text: string }) {
  const parts = text.split(SAN);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <b key={i} className="font-semibold text-ink">{p}</b> : p))}</>;
}

/** In the place of everything that would give the answer away, while a question of the coach is open. */
export function HiddenWhileAsked() {
  return (
    <p className={cx(PANEL_PART, 'text-[15px] text-muted')} data-hidden-while-asked>
      The engine and its answers are hidden until you have answered the coach.
    </p>
  );
}

/**
 * The three questions, one line each, in the look of Why? on the other boards (ui/why/WhyPanel.tsx); all three are always
 * there, so what stands under them keeps its place from move to move. Pressing a row lights it (its drawing on the board); pressing it again shows its
 * next board when it has one (a trap after "They threaten ..."), else turns it off.
 */
export function QuestionRows({ rows, lit, step = 0, onLit, waiting, note }: {
  rows: QuestionRow[];
  lit: LineId | null;
  /** Which board of the lit row is shown (0: its first). */
  step?: number;
  /** `step`: the board of the row to show (the next one when the lit row is pressed again). */
  onLit: (q: LineId | null, step?: number) => void;
  /** The engine is still working on the facts. */
  waiting: boolean;
  /** Said in every empty row instead of the default (the engine could not start). */
  note?: string | null;
}) {
  return (
    <div className="space-y-0.5" data-questions>
      {rows.map((r) => {
        const f = FRAMEWORK.find((x) => x.id === r.q)!;
        const colour = LINE_COLOR[f.tone];
        const on = lit === r.q;
        const more = on && step + 1 < r.views.length;
        const empty = note ?? (waiting ? 'Thinking…' : 'Nothing found.');
        return (
          <button
            key={r.q}
            type="button"
            data-question={r.q}
            aria-pressed={on}
            onClick={() => (more ? onLit(r.q, step + 1) : onLit(on ? null : r.q, 0))}
            title={more ? 'Show its next board' : on ? 'Hide this on the board' : `Show ${f.name} on the board`}
            className={cx('grid w-full grid-cols-[5.5rem_1fr] items-start gap-2 rounded-md px-2 py-1 text-left text-[15px] leading-snug', !on && 'hover:bg-raised')}
            style={on ? { boxShadow: `inset 0 0 0 1px ${colour}`, background: `color-mix(in srgb, ${colour} 12%, transparent)` } : undefined}
          >
            <span className="flex items-center gap-2 font-semibold">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colour }} />
              {f.name}
            </span>
            <span className={r.texts.length && !note ? 'text-ink/90' : 'text-muted'}>
              {r.texts.length && !note ? r.texts.map((t, i) => <span key={i}>{i > 0 && ' '}<WithMoves text={t} /></span>) : empty}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The height of one engine line, and the gap under it, in pixels. */
const ROW = 29;
const ROW_GAP = 4;
/** What the numbers say, for who opens the settings to find out (engine/lineText.ts: always from White's side). */
const SCORE_HELP = 'The numbers count in pawns: + White is ahead, − Black is ahead. M3: checkmate in 3 moves.';
const short = (e: EngineKind) => (e === 'full' ? 'Full' : 'Lite');
const timeWords = (s: number) => (s ? `${s} s` : 'until stopped');

/**
 * The engine's top lines for the position on the board, one text line each (pointing at a cut one shows it whole). Which
 * engine it is, how long it may think and what the numbers mean are behind ⚙: the live engine (the same settings as in Settings) and, inside a game, what the game
 * was checked with and "Re-check this game" with a chosen engine and strength (it analyses that one game again, with
 * every engine, and saves it). The Engine tool beside the board turns it off.
 */
export function EngineBox({ fen, lines, thinking, onPick, gameId, saved = false }: {
  fen: string;
  lines: EngineLine[];
  thinking: boolean;
  onPick: (uci: string) => void;
  /** The game on the board: its analysis and "Re-check this game" show in ⚙. */
  gameId?: string;
  /** The lines shown are the saved ones of the game's analysis, not the live engine's. */
  saved?: boolean;
}) {
  const settings = useApp((s) => s.settings);
  const save = useApp((s) => s.saveSettings);
  const set = readEngineSettings(settings);
  const [open, setOpen] = useState(false);
  const toMove = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const shown = lines.slice(0, set.boardLines);
  const sel = 'min-w-0 flex-1 rounded-md border border-line bg-raised px-1.5 py-1 text-xs text-ink';
  return (
    <div data-engine>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span title={saved ? 'The lines saved with the game\'s analysis.' : `${ENGINE_BUILDS[set.engine].label}: ${set.boardLines} ${set.boardLines === 1 ? 'line' : 'lines'}, thinking ${timeWords(set.boardSeconds)}.`}>Engine</span>
        {thinking && <Loader2 size={12} className="shrink-0 animate-spin" aria-label="Thinking" />}
        <button type="button" aria-expanded={open} aria-label="Engine settings" title="Engine settings" onClick={() => setOpen((o) => !o)}
          className={cx('ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md', open ? 'bg-accent/15 text-accent' : 'text-ink hover:bg-raised')}>
          <Settings2 size={15} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="mt-1 space-y-2 rounded-lg border border-line/60 p-2" data-engine-settings>
          <div>
            <p className="mb-1 text-xs text-muted">Live engine</p>
            <div className="flex gap-1.5">
              <select aria-label="Engine" className={sel} value={set.engine} onChange={(e) => void save({ engine: e.target.value as EngineKind })}>
                {(['lite', 'full'] as const).map((k) => <option key={k} value={k}>{short(k)}</option>)}
              </select>
              <select aria-label="Lines" className={sel} value={set.boardLines} onChange={(e) => void save({ boardLines: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'line' : 'lines'}</option>)}
              </select>
              <select aria-label="Thinking time" className={sel} value={set.boardSeconds} onChange={(e) => void save({ boardSeconds: Number(e.target.value) })}>
                {BOARD_TIMES.map((t) => <option key={t} value={t}>{t ? `${t} s` : 'No limit'}</option>)}
              </select>
            </div>
          </div>
          {gameId && <GameCheck gameId={gameId} sel={sel} />}
          <p className="text-xs text-muted" data-score-help>{SCORE_HELP}</p>
        </div>
      )}
      {/* the room of all rows is kept while it thinks: nothing under the box jumps */}
      <div className="mt-1 space-y-1" style={{ minHeight: set.boardLines * ROW + (set.boardLines - 1) * ROW_GAP }}>
        {shown.length === 0 && !thinking && <p className="px-2 py-1 text-sm text-muted">No moves here.</p>}
        {shown.map((l, i) => {
          const preview = linePreview(fen, l.pv?.length ? l.pv : [l.uci], 8);
          return (
            <button key={l.uci + i} type="button" onClick={() => onPick(l.uci)} title={`${preview}\nPress to play its first move`}
              className={cx('flex w-full items-start gap-3 rounded-lg px-2 py-1 text-left text-[15px] leading-snug hover:bg-raised', i === 0 && 'bg-raised/70')}>
              <b className="w-12 shrink-0 tabular-nums">{lineScore(l, toMove)}</b>
              <span className={cx('min-w-0 truncate', i === 0 ? 'text-ink' : 'text-ink/75')}>{preview}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A small menu behind ⋯. Closes on a click outside or Escape. */
export function MoreMenu({ items }: { items: { label: string; icon?: ReactNode; onClick?: () => void; href?: string; hidden?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const cls = 'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-raised';
  return (
    <div ref={box} className="relative ml-auto shrink-0">
      <button type="button" aria-label="More" aria-expanded={open} title="More" onClick={() => setOpen((o) => !o)}
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-raised font-bold text-ink hover:bg-line">⋯</button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-30 w-56 rounded-xl border border-line bg-surface p-1 shadow-xl">
          {items.filter((i) => !i.hidden).map((i) => i.href ? (
            <a key={i.label} role="menuitem" href={i.href} target="_blank" rel="noreferrer" className={cls} onClick={() => setOpen(false)}>{i.icon}{i.label}</a>
          ) : (
            <button key={i.label} role="menuitem" type="button" className={cls} onClick={() => { setOpen(false); i.onClick?.(); }}>{i.icon}{i.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the colours mean (the "Key" tool; "Colours" on the Play page is the switch that paints takes). */
export function ColourKey({ onClose }: { onClose: () => void }) {
  const row = (swatch: ReactNode, name: string, text: string) => (
    <div className="grid grid-cols-[2rem_1fr] items-center gap-2.5">
      {swatch}
      <p className="text-sm"><b>{name}</b> {text}</p>
    </div>
  );
  const bar = (c: string) => <span className="h-2 rounded" style={{ background: c }} />;
  return (
    <div role="dialog" aria-label="Colour key" className="absolute left-full top-0 z-30 ml-2 w-72 space-y-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
      {row(bar(LINE_COLOR.red), 'Red = Threat?', 'What they can do to you: their threat, your pieces they can take, and the traps against the move you want to play.')}
      {row(bar(LINE_COLOR.blue), 'Blue = Chance?', 'What you can do to them: your checks, takes and attacks.')}
      {row(bar(LINE_COLOR.green), 'Green = Better?', 'Your best move.')}
      {row(bar('var(--color-accent)'), 'Gold:', 'a button that is on, or something you can click.')}
      {row(<span className="rounded-full bg-bad px-1 text-center text-[10px] font-bold text-bg">??</span>, 'Corner badge:', 'the mark of the move played.')}
      <button type="button" onClick={onClose} className="w-full rounded-md bg-raised py-1 text-sm text-muted hover:text-ink">Close</button>
    </div>
  );
}

/**
 * ⚙ inside a game: what the game's marks were worked out with (and how long it took), and "Re-check this game" with a
 * chosen engine and strength. The re-check is a run of that one game (ui/analyse/runStore.ts checkGame): every engine
 * works on it, it carries on if he leaves the page, and it is saved like every analysis. Not while another run is going.
 */
function GameCheck({ gameId, sel }: { gameId: string; sel: string }) {
  const settings = useApp((s) => s.settings);
  const analyses = useApp((s) => s.analyses);
  const game = useApp((s) => s.games.find((g) => g.id === gameId));
  const status = useRun((s) => s.status);
  const progress = useRun((s) => s.progress);
  const checkGame = useRun((s) => s.checkGame);
  const set = readEngineSettings(settings);
  const [choice, setChoice] = useState<EngineChoice>({ engine: set.engine, strength: set.strength, lines: set.gradingLines });
  const analysis = analyses[gameId];
  const own = analysis ? parseStamp(analysis.budgetVersion) : null;
  const engines = workerCount(settings.analysisWorkers, choice.engine);
  const est = useMemo(
    () => (game ? estimatePositions({ positions: [game.plyCount + 1], analyses, choice, engines }) : null),
    [game, analyses, choice, engines],
  );
  if (!game || game.plyCount <= 0) return null;
  const active = status === 'running' || status === 'paused';
  const mine = active && !!progress?.running.includes(gameId) && progress.total === 1;
  const same = !!analysis && analysis.budgetVersion === stampFor(choice);
  return (
    <div data-game-check>
      <p className="mb-1 text-xs text-muted">
        {analysis
          ? <>This game: {own ? `${ENGINE_BUILDS[own.engine].label} · ${STRENGTH_LABEL[own.strength]}` : 'an older analysis'} · marks compare the {linesWords(budgetsFor(own?.strength ?? 'standard', own?.lines))}</>
          : 'This game is not analysed yet.'}
      </p>
      <div className="flex gap-1.5">
        <select aria-label="Re-check engine" className={sel} value={choice.engine} onChange={(e) => setChoice({ ...choice, engine: e.target.value as EngineKind })}>
          {(['lite', 'full'] as const).map((k) => <option key={k} value={k}>{short(k)}</option>)}
        </select>
        <select aria-label="Re-check strength" className={sel} value={choice.strength} onChange={(e) => setChoice({ ...choice, strength: e.target.value as Strength })}>
          {STRENGTHS.map((st) => <option key={st} value={st}>{STRENGTH_LABEL[st]}</option>)}
        </select>
        <select aria-label="Re-check lines" className={sel} value={choice.lines ?? 3} onChange={(e) => setChoice({ ...choice, lines: Number(e.target.value) as GradingLines })}>
          {GRADING_LINES.map((n) => <option key={n} value={n}>{GRADING_LINES_LABEL[n]}</option>)}
        </select>
      </div>
      {mine ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
          <Loader2 size={12} className="animate-spin" aria-hidden />
          Re-checking this game… {progress && progress.positionsTotal > 0 ? `${Math.round((100 * progress.positionsDone) / progress.positionsTotal)}%` : ''}
        </p>
      ) : active ? (
        <p className="mt-1.5 text-xs text-muted">
          {status === 'paused' ? 'A run is paused.' : 'A run is going.'} Re-check this game when it ends, or{' '}
          <Link to="/analyse" className="text-accent hover:underline">stop it</Link>.
        </p>
      ) : same ? (
        <p className="mt-1.5 text-xs text-muted">Already checked with {short(choice.engine)} · {STRENGTH_LABEL[choice.strength]} · {GRADING_LINES_LABEL[choice.lines ?? 3].toLowerCase()}.</p>
      ) : (
        <button type="button" onClick={() => checkGame(gameId, choice)}
          title={est ? ESTIMATE_FROM[est.from] : undefined}
          className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-raised px-2 py-1.5 text-xs font-medium text-ink hover:bg-line">
          <RefreshCw size={12} aria-hidden /> {analysis ? 'Re-check this game' : 'Analyse this game'}{est ? ` · about ${formatDuration(est.ms / 1000)}` : ''}
        </button>
      )}
    </div>
  );
}
