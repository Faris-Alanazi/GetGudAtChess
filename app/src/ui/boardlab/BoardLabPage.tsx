// The analysis board (/board), in the review page's board frame (ui/frame): the board as big and in the same place as
// on the review. Left, the board tools: square names, draw, save, flip, the engine, the B and T hints, Why?, set up a
// position and full screen. Beside the board the score bar (an empty track while the engine is off). Right, the panel
// of every board page (ui/frame/SidePanel): back to My games, the page's name and "Play from here"; then Why?'s lines,
// the engine's lines, what players worldwide play here and "Copy or paste" (closed until opened); at the bottom the
// moves, the step buttons and the coach, as on the review. Setting up a position happens in the same frame: the
// editor's board in the board's place, the pieces, who moves next and Done / Cancel in the panel; the tools that need a
// finished position are locked meanwhile, so nothing moves.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  Bookmark as BookmarkIcon, BookmarkCheck, Bot, Check, ChevronDown, ClipboardCopy, Cpu, Eraser, Hand, Pencil, Repeat2,
  RotateCcw, Trash2, Upload, X,
} from 'lucide-react';
import type { Color } from '../../contracts/types';
import { parseGame } from '../../core';
import { Board, type BoardShape } from '../board/Board';
import type { CoreHandle } from '../board/core/BoardCore';
import type { Piece, Role } from '../board/core/placement';
import { BoardTalk, type BoardTalkHandle } from '../../coach/talk/BoardTalk';
import { POSITION_QUESTIONS } from '../../coach/talk/questions';
import type { CoachAction } from '../../coach/protocol';
import { BoardTools, RailButton, RailLine } from '../board/BoardTools';
import { samePosition } from '../bookmarks/BookmarkButton';
import { FullScreenTile } from '../frame/FullScreenTile';
import { EngineBox, HiddenWhileAsked } from '../games/review/parts';
import { useApp } from '../../store/useApp';
import { useLiveLines } from '../../engine/useLiveLines';
import { readEngineSettings } from '../../engine/settings';
import { inputFromMoves } from '../../why/views';
import { useWhy } from '../why/useWhy';
import { WHY_PART, WhyButton, WhyLines } from '../why/WhyPanel';
import { HintToggles, hintEngine, useHintArrows, useHintKeys, withHints } from '../hints';
import { LockedTile, LockedTools } from '../study/parts';
import { EvalBar } from '../board/EvalBar';
import { playSound } from '../board/sounds';
import { coachShapesFor } from '../../coach/shapes';
import { Segmented, cx } from '../kit';
import { firstPlyOf, other, positionProblem, splitUci, turnOf } from '../play/helpers';
import { EditorBoard, type EditTool } from './EditorBoard';
import { WorldMoves } from '../explorer/WorldMoves';
import { BoardFrame } from '../frame/BoardFrame';
import { CoachSection } from '../frame/CoachSection';
import { PlayerBar } from '../frame/PlayerBar';
import { MovesPart } from '../frame/MovesPart';
import { PANEL_BAR, PANEL_GOLD, PANEL_ICON, PANEL_PART, PANEL_SMALL, SidePanel } from '../frame/SidePanel';
import { StepButtons } from '../frame/StepButtons';
import { materialOf } from '../frame/material';
import '../board/pieces.css';

interface Step { san: string; uci: string; fen: string }

const EMPTY = '8/8/8/8/8/8/8/8';
const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
const ROLE_NAME: Record<Role, string> = { king: 'King', queen: 'Queen', rook: 'Rook', bishop: 'Bishop', knight: 'Knight', pawn: 'Pawn' };

/** What the tools say while a position is set up. */
const LOCKED_BY_SETUP = 'Opens when the position is set up';
/** A small button that stays pressed (the set-up tools): no colour class shared between the two states. */
const PICK = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-sm';
const PICK_OFF = 'border-line bg-raised text-ink hover:bg-line/60';

function pieceMap(placement: string): Map<string, string> {
  const m = new Map<string, string>();
  placement.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        m.set('abcdefgh'[f] + String(8 - i), ch);
        f++;
      }
    }
  });
  return m;
}

/** Castling rights from where the kings and rooks stand. */
function castlingFor(placement: string): string {
  const m = pieceMap(placement);
  let s = '';
  if (m.get('e1') === 'K') {
    if (m.get('h1') === 'R') s += 'K';
    if (m.get('a1') === 'R') s += 'Q';
  }
  if (m.get('e8') === 'k') {
    if (m.get('h8') === 'r') s += 'k';
    if (m.get('a8') === 'r') s += 'q';
  }
  return s || '-';
}

export default function BoardLabPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = useMemo(() => {
    const f = params.get('fen');
    return f && !positionProblem(f) ? f : DEFAULT_POSITION;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [startFen, setStartFen] = useState(initial);
  const [line, setLine] = useState<Step[]>([]);
  const [idx, setIdx] = useState(0);
  const [orientation, setOrientation] = useState<Color>('white');
  const [mode, setMode] = useState<'play' | 'edit'>('play');
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  // the talk with the coach about this position (/board?fen=...&coach=1 opens it straight away)
  const coachRef = useRef<BoardTalkHandle>(null);
  const [coachOpen, setCoachOpen] = useState(() => params.get('coach') === '1');
  const [coachDraw, setCoachDraw] = useState<{ fens: string[]; shapes: BoardShape[] } | null>(null);
  function onCoachAction(a: CoachAction) {
    if (a.type === 'draw') {
      setCoachDraw({
        fens: a.fens,
        shapes: [
          ...a.arrows.map((x) => ({ orig: x.from, dest: x.to, brush: x.color })),
          ...a.squares.map((x) => ({ orig: x.square, brush: x.color, label: x.label })),
        ],
      });
    } else if (a.type === 'clear_drawings') setCoachDraw(null);
  }

  const fen = idx === 0 ? startFen : line[idx - 1].fen;
  const turn = turnOf(fen);
  const firstPly = firstPlyOf(startFen);
  const status = useMemo(() => {
    try {
      const c = new Chess(fen);
      if (c.isCheckmate()) return `Checkmate. ${turn === 'white' ? 'Black' : 'White'} wins.`;
      if (c.isStalemate()) return 'Stalemate. It is a draw.';
      if (c.isInsufficientMaterial()) return 'Draw. Not enough pieces left to checkmate.';
      return null;
    } catch {
      return null;
    }
  }, [fen, turn]);

  function loadPosition(f: string, steps: Step[] = [], at = 0) {
    setStartFen(f);
    setLine(steps);
    setIdx(at);
  }

  // ----- moving -----
  function onMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') {
    if (coachRef.current?.ownerMove(fen, from + to + (promotion ?? ''))) return;
    const c = new Chess(fen);
    let mv;
    try {
      mv = c.move({ from, to, promotion });
    } catch {
      playSound('error');
      return;
    }
    const step: Step = { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), fen: c.fen() };
    if (line[idx]?.uci === step.uci) setIdx(idx + 1);
    else {
      setLine([...line.slice(0, idx), step]);
      setIdx(idx + 1);
    }
  }
  const go = (to: number) => setIdx(Math.max(0, Math.min(line.length, to)));
  const playUci = (uci: string) => {
    const m = splitUci(uci);
    onMove(m.from, m.to, m.promotion);
  };
  const flip = () => setOrientation((o) => other(o));

  // keys: the arrows, Home and End step through the moves (not while a position is set up); F flips the board
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own shortcuts (Ctrl+F, Alt+Left)
      if (e.key === 'f') flip();
      else if (mode !== 'play') return;
      else if (e.key === 'ArrowLeft') go(idx - 1);
      else if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(line.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ----- engine: the analysis board's lines (engine, lines and time from Settings, or the ⚙ of the engine box) -----
  const [engineOn, setEngineOn] = useState(false);
  const engineLive = engineOn && mode === 'play';
  const engineSet = readEngineSettings(useApp((st) => st.settings));
  const live = useLiveLines(engineLive ? fen : null, {
    engine: engineSet.engine, lines: engineSet.boardLines, seconds: engineSet.boardSeconds, on: engineLive,
  });
  const engineLines = engineLive ? (live.update?.lines ?? []) : [];
  useEffect(() => {
    const lines = live.update?.lines;
    // the B arrow follows the top line: the hint arrows use these lines, no second search of the same position
    if (lines?.length) hintEngine.prime(fen, lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.update]);

  // ----- "Show best move" and "Show threat" (ui/hints): the engine's look at the position on the board. Not while a
  // position is set up, nor while a question of the coach is open (they would give the answer away). B and T switch them.
  const [coachQuestion, setCoachQuestion] = useState(false);
  const hints = useHintArrows({ fen, enabled: mode === 'play' && !coachQuestion });
  // "Why?" (src/why): the last move on the board (or the position, before any move); each line shows its own board
  const whyState = useWhy(mode === 'play' ? inputFromMoves(startFen, line.slice(0, idx), orientation) : null);
  const whyView = mode === 'play' ? whyState.view : null;
  useHintKeys(mode === 'play');

  // the score bar: the engine's top line, once the engine has one (or knows there is no move left)
  let whiteWin: number | undefined;
  let mate: number | undefined;
  if (engineLive && live.update && (live.update.lines.length || live.update.done)) {
    const top = live.update.lines[0];
    if (top) {
      whiteWin = turn === 'white' ? top.win : 100 - top.win;
      mate = top.mate || undefined;
    } else if (status?.startsWith('Checkmate')) whiteWin = turn === 'white' ? 0 : 100;
    else whiteWin = 50;
  }

  // ----- the bookmark of the position on the board (the Save tool) -----
  const savedMark = useApp((s) => s.bookmarks.find((b) => samePosition(b.fen, fen)));
  const saveBookmark = useApp((s) => s.saveBookmark);
  const removeBookmark = useApp((s) => s.removeBookmark);
  function toggleBookmark() {
    if (savedMark) return void removeBookmark(savedMark.id);
    const now = Date.now();
    void saveBookmark({ id: `bm-${now}-${Math.floor(Math.random() * 1e6)}`, fen, createdAt: now, label: 'A position from the analysis board', source: 'board', orientation });
  }

  // ----- position text boxes ("Copy or paste", closed until opened) -----
  const [pasteOpen, setPasteOpen] = useState(false);
  const [fenText, setFenText] = useState(fen);
  useEffect(() => setFenText(fen), [fen]);
  const [pgnText, setPgnText] = useState('');

  function loadFenText() {
    const f = fenText.trim().replace(/\s+/g, ' ');
    const problem = positionProblem(f);
    if (problem) {
      setMessage({ text: `That position could not be used. ${problem}`, bad: true });
      return;
    }
    loadPosition(f);
    setMode('play');
    setMessage({ text: 'Position loaded.' });
  }
  function loadPgnText() {
    try {
      const g = parseGame(pgnText);
      if (g.moves.length === 0) {
        setMessage({ text: 'No moves were found in that game text.', bad: true });
        return;
      }
      const steps = g.moves.map((m) => ({ san: m.san, uci: m.uci, fen: m.fenAfter }));
      loadPosition(g.startFen, steps, steps.length);
      setMode('play');
      setMessage({ text: `Game loaded: ${steps.length} moves.` });
    } catch {
      setMessage({ text: 'That game text could not be read. Copy the whole game (PGN) and try again.', bad: true });
    }
  }
  async function copyFen() {
    try {
      await navigator.clipboard.writeText(fen);
      setMessage({ text: 'Position copied.' });
    } catch {
      setMessage({ text: 'Copying did not work. Select the text and copy it yourself.', bad: true });
    }
  }

  // ----- edit mode -----
  const [placement, setPlacement] = useState(fen.split(' ')[0]);
  const [editTurn, setEditTurn] = useState<Color>('white');
  const [tool, setTool] = useState<EditTool>('move');
  const [editError, setEditError] = useState<string | null>(null);
  const editBoard = useRef<CoreHandle>(null);

  function startEdit() {
    setPlacement(fen.split(' ')[0]);
    setEditTurn(turn);
    setTool('move');
    setEditError(null);
    setMode('edit');
    setMessage(null);
  }
  function finishEdit() {
    const f = `${placement} ${editTurn === 'white' ? 'w' : 'b'} ${castlingFor(placement)} - 0 1`;
    const problem = positionProblem(f);
    if (problem) {
      setEditError(problem);
      return;
    }
    loadPosition(f);
    setMode('play');
  }
  const sameTool = (a: EditTool, b: EditTool) =>
    typeof a === 'string' || typeof b === 'string' ? a === b : a.role === b.role && a.color === b.color;

  function paletteButton(p: Piece) {
    const on = sameTool(tool, p);
    return (
      <button
        key={p.color + p.role}
        type="button"
        aria-label={`${p.color} ${ROLE_NAME[p.role]}`}
        title={`${p.color === 'white' ? 'White' : 'Black'} ${ROLE_NAME[p.role].toLowerCase()}`}
        onClick={() => setTool(on ? 'move' : p)}
        // a tap chooses the piece, a drag brings a new one onto the board (a finger that drags it does not scroll)
        onPointerDown={(e) => { if (e.button === 0) editBoard.current?.take(p, e); }}
        className={cx('flex aspect-square w-full touch-none items-center justify-center rounded-lg', on ? 'bg-accent/25 ring-2 ring-accent' : 'bg-raised hover:bg-line')}
      >
        {/* The board's own picture of the piece (pieces.css): no cross on the king or the bishop. */}
        <span
          aria-hidden
          className="pointer-events-none h-[80%] w-[80%] bg-contain bg-center bg-no-repeat"
          style={{ backgroundImage: `var(--pc-${p.color}-${p.role})` }}
        />
      </button>
    );
  }

  // ----- what the board shows -----
  const last = idx > 0 ? line[idx - 1] : undefined;
  const lastMove: [string, string] | undefined = last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined;
  const over = !!status && !status.startsWith('Draw. Not');
  // the taken pieces and +N beside each side, of the position on the board (the one being set up, or Why?'s board)
  const material = materialOf(mode === 'edit' ? placement : (whyView?.fen ?? fen));
  const bar = (c: Color) => <PlayerBar color={c} name={c === 'white' ? 'White' : 'Black'} material={material[c]} />;

  // ----- the rail: the board tools -----
  const boardTools = (
    <>
      {mode === 'play' && <HintToggles size="sm" rail waiting={hints.waiting} problem={hints.problem} />}
      {mode === 'play' && <WhyButton why={whyState} rail />}
    </>
  );
  const rail = (
    <BoardTools rail>
      {mode === 'play' ? (
        <RailButton icon={savedMark ? <BookmarkCheck size={17} /> : <BookmarkIcon size={17} />} name="Save" on={!!savedMark}
          title={savedMark ? 'Saved in Bookmarks. Press to remove it.' : 'Save this position to look at later'} onClick={toggleBookmark} />
      ) : <LockedTile icon={<BookmarkIcon size={17} />} name="Save" when={LOCKED_BY_SETUP} />}
      <RailButton icon={<Repeat2 size={17} />} name="Flip" keyHint="F" title="Flip the board (F)" onClick={flip} />
      <RailLine />
      {mode === 'play' && (
        <RailButton icon={<Cpu size={17} />} name="Engine" on={engineOn} onClick={() => setEngineOn(!engineOn)}
          title={engineOn ? 'Turn the engine off' : "Turn the engine on: its best lines and the score bar"} />
      )}
      {boardTools}
      {mode === 'edit' && <LockedTools when={LOCKED_BY_SETUP} />}
      <RailLine />
      <RailButton icon={<Pencil size={17} />} name="Set up" on={mode === 'edit'} onClick={mode === 'edit' ? finishEdit : startEdit}
        title={mode === 'edit' ? 'Done: use this position' : 'Set up a position'} />
      <FullScreenTile />
    </BoardTools>
  );

  // ----- the right panel -----
  const back = { to: '/games', label: 'My games' };
  const title = 'Analysis board';

  const copyPaste = (
    <div className="border-b border-line" data-copy-paste>
      <button type="button" aria-expanded={pasteOpen} onClick={() => setPasteOpen(!pasteOpen)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[15px] font-semibold hover:bg-raised">
        <ClipboardCopy size={16} aria-hidden /> Copy or paste
        <ChevronDown size={16} className={cx('ml-auto text-muted transition-transform', pasteOpen && 'rotate-180')} aria-hidden />
      </button>
      {pasteOpen && (
        <div className="px-3 pb-3">
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-muted">Position code (FEN)</span>
            <input
              value={fenText}
              onChange={(e) => setFenText(e.target.value)}
              spellCheck={false}
              className="h-9 w-full rounded-lg border border-line bg-bg px-2.5 font-mono text-xs"
            />
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button type="button" className={PANEL_SMALL} onClick={copyFen}><ClipboardCopy size={14} aria-hidden /> Copy</button>
            <button type="button" className={PANEL_SMALL} onClick={loadFenText}><Upload size={14} aria-hidden /> Use this position</button>
          </div>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">A whole game (PGN)</span>
            <textarea
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder="Paste a game here"
              className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-xs"
            />
          </label>
          <button type="button" className={cx(PANEL_SMALL, 'mt-1')} disabled={!pgnText.trim()} onClick={loadPgnText}><Upload size={14} aria-hidden /> Load the game</button>
          {message && <p className={cx('mt-2 text-sm', message.bad ? 'text-bad' : 'text-good')}>{message.text}</p>}
        </div>
      )}
    </div>
  );

  const panel = mode === 'edit' ? (
    <SidePanel
      back={back}
      title={title}
      controls={(
        <>
          <button type="button" onClick={finishEdit} className={PANEL_GOLD}><Check size={15} aria-hidden /> Done</button>
          <button type="button" onClick={() => setMode('play')} className={PANEL_BAR}><X size={15} aria-hidden /> Cancel</button>
        </>
      )}
    >
      <div data-setup>
        <div className={PANEL_PART}>
          <p className="text-[15px] font-semibold">Set up a position</p>
          <p className="mt-1 text-sm text-muted">
            Tap a piece, then tap squares to place it. Or drag a piece onto the board. Drag a piece off the board to remove it.
          </p>
          {(['white', 'black'] as const).map((c) => (
            <div key={c} className="mt-2 grid grid-cols-6 gap-1.5">
              {ROLES.map((r) => paletteButton({ role: r, color: c }))}
            </div>
          ))}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={tool === 'move'} onClick={() => setTool('move')}
              className={cx(PICK, tool === 'move' ? 'border-accent/60 bg-accent/15 text-accent' : PICK_OFF)}>
              <Hand size={14} aria-hidden /> Move pieces
            </button>
            <button type="button" aria-pressed={tool === 'remove'} onClick={() => setTool(tool === 'remove' ? 'move' : 'remove')}
              className={cx(PICK, tool === 'remove' ? 'border-bad/50 bg-bad/15 text-bad' : PICK_OFF)}>
              <Trash2 size={14} aria-hidden /> Bin (tap to remove)
            </button>
          </div>
          <p className="mb-1 mt-3 text-[13px] text-muted">Who moves next</p>
          <Segmented
            label="Side to move"
            options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }]}
            value={editTurn}
            onChange={setEditTurn}
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button type="button" className={PANEL_SMALL} onClick={() => setPlacement(EMPTY)}><Eraser size={14} aria-hidden /> Clear the board</button>
            <button type="button" className={PANEL_SMALL} onClick={() => setPlacement(DEFAULT_POSITION.split(' ')[0])}><RotateCcw size={14} aria-hidden /> Start position</button>
          </div>
          {editError && <p className="mt-2 text-sm text-bad" data-edit-error>{editError}</p>}
        </div>
        {copyPaste}
      </div>
    </SidePanel>
  ) : (
    // before the first move there is nothing to step through: no list and no step buttons
    <SidePanel
      tall={line.length > 0 || coachOpen}
      back={back}
      title={title}
      right={!over && (
        <button type="button" className={PANEL_SMALL} onClick={() => navigate(`/play?fen=${encodeURIComponent(fen)}`)} title="Play a game against the bot from this position">
          <Bot size={14} aria-hidden /> Play from here
        </button>
      )}
      moves={line.length > 0 && (
        <MovesPart
          moves={line.map((s, i) => ({ ply: firstPly + i, san: s.san }))}
          current={idx > 0 ? firstPly + idx - 1 : 0}
          onSelect={(p) => go(p - firstPly + 1)}
        />
      )}
      controls={line.length > 0 && (
        <StepButtons at={idx} last={line.length} go={go}>
          <button type="button" className={PANEL_ICON} disabled={idx >= line.length} onClick={() => setLine(line.slice(0, idx))}
            title="Remove the moves after this one" aria-label="Remove the moves after this one">
            <Trash2 size={16} aria-hidden />
          </button>
        </StepButtons>
      )}
      foot={(
        <CoachSection open={coachOpen} onOpen={() => setCoachOpen(true)}>
          <BoardTalk
            ref={coachRef}
            mode="position"
            keep="board-position"
            daily
            board={{ fen, ply: 0, inSideLine: false }}
            hello="Ask me about this position. I always see the board as it is now."
            questions={POSITION_QUESTIONS}
            onAction={onCoachAction}
            onGoTo={(_ply, f) => {
              const at = f === undefined ? -1 : [startFen, ...line.map((s) => s.fen)].indexOf(f);
              if (at >= 0) go(at);
            }}
            onQuestion={setCoachQuestion}
            onClose={() => { setCoachOpen(false); setCoachDraw(null); setCoachQuestion(false); }}
          />
        </CoachSection>
      )}
    >
      {status && <p className="border-b border-line px-3 py-2 text-sm font-medium text-warn" data-status>{status}</p>}
      {coachQuestion ? <HiddenWhileAsked /> : (
        <>
          {whyState.open && (
            <div className={WHY_PART}><WhyLines why={whyState} /></div>
          )}
          {engineOn && (
            <div className={PANEL_PART}>
              <EngineBox fen={fen} lines={engineLines} thinking={!live.update?.done} onPick={playUci} />
            </div>
          )}
          {/* what players worldwide play from here; the next move of a loaded game or line is marked */}
          <WorldMoves fen={fen} onPick={(uci) => { const m = splitUci(uci); onMove(m.from, m.to, m.promotion); }}
            mark={line[idx] ? { uci: line[idx].uci, san: line[idx].san, label: 'next' } : undefined} />
        </>
      )}
      {copyPaste}
    </SidePanel>
  );

  return (
    <BoardFrame
      rail={rail}
      evalBar={(
        <div className={cx('flex w-full transition-opacity', engineLive && whiteWin === undefined && 'opacity-30')}>
          <EvalBar whiteWin={whiteWin} orientation={orientation} mate={mate} off={!engineLive || coachQuestion} />
        </div>
      )}
      top={bar(other(orientation))}
      bottom={bar(orientation)}
      onWheelStep={mode === 'play' ? (d) => go(idx + d) : undefined}
      board={mode === 'edit' ? (
        <EditorBoard
          ref={editBoard}
          placement={placement}
          orientation={orientation}
          tool={tool}
          onChange={(p) => { setPlacement(p); setEditError(null); }}
        />
      ) : (
        <Board
          fen={whyView?.fen ?? fen}
          orientation={orientation}
          lastMove={whyView && whyView.fen !== fen ? undefined : lastMove}
          movable={whyView && whyView.fen !== fen ? 'none' : 'both'}
          onMove={onMove}
          shapes={whyView ? whyState.shapes : withHints(coachDraw ? coachShapesFor(coachDraw, fen) : [], hints.shapes)}
        />
      )}
      side={panel}
    />
  );
}
