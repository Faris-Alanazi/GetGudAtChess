// The game review page (/games/:id): a big board in the shared board frame (ui/frame), and on the right, top to bottom:
// the game line with a ⋯ menu, the move and its mark with "Play the line", the three questions that explain the move
// (they draw on the board, one colour at a time), the engine's top lines with ⚙, a small move list of 3 rows, the step
// buttons, and at the bottom "Ask the coach" (closed until opened): the talk with the coach about this game.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  ArrowLeft, Bookmark as BookmarkIcon, BookmarkCheck, Cpu, ExternalLink, FileText, GraduationCap, Lightbulb, Loader2, Play, Repeat2, Undo2,
} from 'lucide-react';
import type { Color, GameAnalysis, GameRecord, MoveRecord, ParsedGame } from '../../contracts/types';
import { EnginePool, SPECIAL_VERSION, markReason, parseGame, specialsOf, withSpecials } from '../../core';
import { useWhy } from '../why/useWhy';
import { WHY_PART } from '../why/WhyPanel';
import type { WhyInput } from '../../why/why';
import { useApp } from '../../store/useApp';
import { Board, type BoardBadge, type BoardHighlight, type BoardShape } from '../board/Board';
import { BoardTools, RailButton, RailLine } from '../board/BoardTools';
import { HintToggles, hintEngine, useHintArrows, useHintKeys, withHints } from '../hints';
import { GameReportCard } from './GameReportCard';
import { gameReport, phasesOf } from './gameReport';
import { numberingOf } from './numbering';
import { EvalBar } from '../board/EvalBar';
import { BOOK_INFO, LABEL_INFO, SPECIAL_INFO, badgeFor, squareColorFor, type Special } from '../board/labels';
import { followBook } from '../../core/openings';
import { bookDoubt, bookEngineChoice } from './review/bookDoubt';
import { useBook } from '../../store/book';
import { MarkPill } from '../board/MarkGlyph';
import { playSound } from '../board/sounds';
import { Button, EmptyState, Page, ProgressBar, cx } from '../kit';
import { formatDate, formatTimeControl } from './GamesList';
import { BoardTalk, type BoardTalkHandle } from '../../coach/talk/BoardTalk';
import { gameQuestions } from '../../coach/talk/questions';
import type { BoardStateMsg, CoachAction } from '../../coach/protocol';
import { coachShapesFor } from '../../coach/shapes';
import { isLesson, lessonLink } from '../../coach/lesson/address';
import LessonView from '../lesson/LessonView';
import { samePosition } from '../bookmarks/BookmarkButton';
import { useLiveLines } from '../../engine/useLiveLines';
import { readEngineSettings } from '../../engine/settings';
import { budgetsFor, parseStamp } from '../../engine/presets';
import { engineCountHere } from '../../engine/workers';
import { workerUrlFor } from '../../engine/files';
import { analyseOneGame } from '../analyse/oneGame';
import { useRun } from '../analyse/runStore';
import { waitingForReview } from '../analyse/reviewSoon';
import { gameLabel } from './origin';
import type { LineId } from '../../framework/lines';
import { BoardFrame } from '../frame/BoardFrame';
import { CoachSection } from '../frame/CoachSection';
import { FullScreenTile } from '../frame/FullScreenTile';
import { MovesPart } from '../frame/MovesPart';
import { PlayerBar } from '../frame/PlayerBar';
import { PANEL_GOLD, PANEL_PART, PANEL_SMALL, PANEL_SMALL_GOLD, SidePanel } from '../frame/SidePanel';
import { StepButtons } from '../frame/StepButtons';
import { materialOf } from '../frame/material';
import { litBoard, litWin, questionRows, toneOf } from './review/rows';
import { ColourKey, EngineBox, HiddenWhileAsked, MoreMenu, QuestionRows } from './review/parts';
import { CourseLine, CourseNote, useLeftCourse } from './review/CourseNote';
import { WorldMoves } from '../explorer/WorldMoves';

interface SideMove { uci: string; san: string; fen: string; from: string; to: string }
/** A line played out on the board: the player's own try, the punishing line, the best line, his course's, or the coach's. */
interface SideLine { basePly: number; kind: 'idea' | 'punish' | 'best' | 'course' | 'coach'; moves: SideMove[]; idx: number; title?: string }

const SIDE_TITLE: Record<SideLine['kind'], string> = { idea: 'Your try', punish: 'How it gets punished', best: 'The best line', course: 'Your course’s line', coach: 'The coach’s line' };

function applyMove(fen: string, from: string, to: string, promotion?: string): SideMove | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from, to, promotion });
    return { uci: from + to + (m.promotion ?? ''), san: m.san, fen: c.fen(), from, to };
  } catch {
    return null;
  }
}

const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** "12. " before a White move, "12… " before the first move when it is Black's. */
function movePrefix(fenBefore: string, first: boolean): string {
  const num = fenBefore.split(' ')[5] ?? '1';
  if (sideToMove(fenBefore) === 'white') return `${num}. `;
  return first ? `${num}… ` : '';
}

function clockText(s?: number): string {
  if (s === undefined) return '–';
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  if (t < 20) return `${m}:${sec.toFixed(1).padStart(4, '0')}`;
  return `${m}:${String(Math.floor(sec)).padStart(2, '0')}`;
}


export default function GameView() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const game = useApp((s) => s.games.find((g) => g.id === id));
  const analysis = useApp((s) => s.analyses[id]);
  const [reportFull, setReportFull] = useState(false);
  if (!game) {
    return (
      <Page title="Game not found">
        <EmptyState title="This game is not saved here" text="It may have been removed." action={<Link to="/games"><Button icon={ArrowLeft}>Back to games</Button></Link>} />
      </Page>
    );
  }
  // the coach's lesson about this game takes the place of the review: nothing beside the board gives an answer away
  if (analysis && isLesson(params)) return <LessonView key={game.id} game={game} analysis={analysis} />;
  return <GameViewInner key={game.id} game={game} analysis={analysis} reportFull={reportFull} setReportFull={setReportFull} />;
}

function GameViewInner({ game, analysis, reportFull, setReportFull }: {
  game: GameRecord;
  analysis?: GameAnalysis;
  /** The Game report's full list open or not: kept here, above the game, so it stays while the page lives. */
  reportFull: boolean;
  setReportFull: (v: boolean) => void;
}) {
  const settings = useApp((s) => s.settings);
  const saveAnalysis = useApp((s) => s.saveAnalysis);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const parsed = useMemo<ParsedGame | null>(() => {
    try {
      return parseGame(game.pgn);
    } catch {
      return null;
    }
  }, [game.pgn]);
  const moves = parsed?.moves ?? [];
  const n = moves.length;
  const startFen = parsed?.startFen ?? new Chess().fen();
  // This page counts steps from the start (`ply` below: 0 = the start, 1 = after the first move). The saved analysis,
  // the ledger, bookmarks, the Moves list, the Game report and ?ply= links use the game's own ply, which differs for a
  // game from a set-up position (Black's move 30 is ply 60). `num` turns one into the other, here only.
  const num = useMemo(() => numberingOf(startFen), [startFen]);

  const initialPly = (() => {
    const q = Number(params.get('ply'));
    // no ?ply= in the address: the start of the game, where the Game report is
    return Number.isFinite(q) && params.has('ply') ? Math.min(n, num.stepOf(Math.round(q))) : 0;
  })();
  const [ply, setPlyState] = useState(initialPly);
  const [orientation, setOrientation] = useState<Color>(game.playerColor);
  const [side, setSide] = useState<SideLine | null>(null);
  // the lit question row: its drawing is on the board (none when the player lands on a move)
  const [lit, setLit] = useState<LineId | null>(null);
  /** Which board of the lit row is shown: pressing the lit row again steps to its next one (review Q4). */
  const [litStep, setLitStep] = useState(0);
  const [keyOpen, setKeyOpen] = useState(false);
  // the rail's Engine and Why? tiles (as on the analysis board): both on when the page opens, as before the tiles
  const [engineOn, setEngineOn] = useState(true);
  const [whyOn, setWhyOn] = useState(true);
  // ----- the talk with the coach: opened only by him (or by a ?coach=1 link he followed) -----
  const [coachOpen, setCoachOpen] = useState(() => params.has('coach'));
  useEffect(() => {
    if (!params.has('coach')) return;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('coach');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [coachDraw, setCoachDraw] = useState<{ fens: string[]; shapes: BoardShape[] } | null>(null);
  const [coachQuestion, setCoachQuestion] = useState(false);
  const coachRef = useRef<BoardTalkHandle>(null);

  // The Game report stays on screen after one of its counts was used, until the player moves on another way.
  const [reportPinned, setReportPinned] = useState(false);
  const setPly = useCallback(
    (p: number) => {
      const v = Math.max(0, Math.min(n, p));
      setPlyState(v);
      setReportPinned(false);
      setSide(null);
      setLit(null);
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('ply', String(num.gamePly(v)));
        next.delete('coach'); // started once already; a reload must not ask again
        return next;
      }, { replace: true });
    },
    [n, num, setParams],
  );

  // Known openings: which of this game's moves are still theory, and the opening's name.
  const book = useBook();
  const bookMoves = useMemo(() => (book ? followBook(book, moves.map((m) => m.fenAfter)) : []), [book, moves]);
  const openingName = bookMoves.length ? bookMoves[bookMoves.length - 1].name : undefined;
  const report = useMemo(() => (analysis ? gameReport(game, analysis, bookMoves, num) : null), [game, analysis, bookMoves, num]);
  const phases = useMemo(() => (analysis ? phasesOf(analysis) : null), [analysis]);
  // the move with which he left one of his own openings
  const left = useLeftCourse(parsed, game.playerColor);

  const recByPly = useMemo(() => {
    const m = new Map<number, MoveRecord>();
    for (const r of analysis?.moves ?? []) m.set(r.ply, r);
    return m;
  }, [analysis]);
  // "Brilliant" and "Great" are saved with the analysis (core/special.ts).
  const specialByPly = useMemo<Map<number, Special>>(() => specialsOf(analysis), [analysis]);
  // An analysis saved before the current rules has no marks yet: work them out once, in the background, and save them.
  const specialsStale = !!analysis && analysis.specialVersion !== SPECIAL_VERSION;
  useEffect(() => {
    if (!analysis || !specialsStale) return;
    let stopped = false;
    const own = parseStamp(analysis.budgetVersion) ?? { engine: 'lite' as const, strength: 'standard' as const };
    const b = budgetsFor(own.strength);
    const engines = new EnginePool(engineCountHere(own.engine, settings.analysisWorkers), workerUrlFor(own.engine, false));
    withSpecials(analysis, (f, o) => engines.analyse(f, { nodes: o.deep ? b.pass2Nodes : b.pass1Nodes, multipv: o.lines }))
      .then(async (next) => {
        if (!stopped && useApp.getState().analyses[game.id] === analysis) await saveAnalysis(next);
      })
      .catch(() => { /* the engine did not start or was stopped: the marks are tried again next time */ })
      .finally(() => engines.terminate());
    return () => {
      stopped = true;
      engines.terminate();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, specialsStale]);

  const fenAt = (p: number) => (p === 0 ? (moves[0]?.fenBefore ?? startFen) : moves[p - 1].fenAfter);
  const baseFen = side ? fenAt(side.basePly) : fenAt(ply);
  const fen = side ? (side.idx === 0 ? baseFen : side.moves[side.idx - 1].fen) : fenAt(ply);
  const gamePly = num.gamePly(ply);
  const rec = !side && ply > 0 ? recByPly.get(gamePly) : undefined;
  const isBook = !side && ply > 0 && !!bookMoves[ply - 1]?.book;
  // a book move the engine dislikes keeps its Book mark but says so (the mistakes list, practice and the coach count it)
  const doubt = isBook ? bookDoubt(rec?.loss, rec?.label) : null;
  const engineChoice = isBook ? bookEngineChoice(rec) : null;

  // ----- the engine rows: the position on the board; the saved analysis first, else the live engine -----
  const engineSet = readEngineSettings(settings);
  const savedLines = !side && ply < n ? recByPly.get(num.gamePly(ply + 1))?.lines : undefined;
  const useSaved = !!savedLines && savedLines.length >= engineSet.boardLines;
  const live = useLiveLines(parsed && !useSaved && engineOn ? fen : null, { engine: engineSet.engine, lines: engineSet.boardLines, seconds: engineSet.boardSeconds, on: !!parsed && !useSaved && engineOn });
  const liveFresh = !!live.update && !useSaved;
  const engineLines = useSaved ? savedLines! : liveFresh ? live.update!.lines : [];
  const thinking = !useSaved && !live.update?.done;
  // the B arrow follows the lines this page already has (the engine box's top line): no second search of the position
  useEffect(() => {
    if (savedLines?.length) hintEngine.prime(fen, savedLines);
  }, [fen, savedLines]);
  useEffect(() => {
    const lines = live.update?.lines;
    // only on a new update: a new position clears the old update first (useLiveLines), so it is never primed as this one
    if (lines?.length) hintEngine.prime(fen, lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.update]);

  // ----- the three questions (src/why), always his: after HIS move, what his move did (from the position before it);
  // after THEIR move, the position he now faces, with him to move (src/why/turn.ts) -----
  const shownMove = !side && ply > 0 ? moves[ply - 1] : undefined;
  const theirTurnCard = !!shownMove && shownMove.color !== game.playerColor;
  const whyInput: WhyInput | null = whyOn && shownMove && !isBook && !coachQuestion
    ? theirTurnCard
      ? { fen: shownMove.fenAfter, turn: true, prev: { fen: shownMove.fenBefore, uci: shownMove.uci } }
      : {
          fen: shownMove.fenBefore,
          played: shownMove.uci,
          mine: true,
          ...(rec ? { loss: rec.loss } : {}),
          ...(ply >= 2 ? { prev: { fen: moves[ply - 2].fenBefore, uci: moves[ply - 2].uci } } : {}),
        }
    : null;
  const whyOwn = analysis ? parseStamp(analysis.budgetVersion) : null;
  // the saved lines of the position the card looks at: before his move, or (after their move) the one he faces
  const whyRec = theirTurnCard ? (ply < n ? recByPly.get(num.gamePly(ply + 1)) : undefined) : rec;
  const whyState = useWhy(
    whyInput,
    whyRec?.lines?.length ? [{ fen: whyRec.fenBefore, lines: whyRec.lines, o: { nodes: budgetsFor(whyOwn?.strength ?? 'standard').pass2Nodes, multipv: whyRec.lines.length } }] : [],
    { auto: true },
  );
  // the move's mark goes along, so Better? never calls another move "best" beside a Best mark (rows.ts)
  const markedBest = rec ? rec.label === 'best' || specialByPly.has(rec.ply) : undefined;
  const rows = useMemo(
    () => questionRows(whyState.why, whyInput ? { ...whyInput, ...(markedBest !== undefined ? { markedBest } : {}) } : undefined),
    [whyState.why, whyInput?.fen, whyInput?.played, markedBest], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ----- B and T (ui/hints), off until he turns them on: the engine's best move (green) and the threat (red) in the
  // position on the board, as on the analysis board. A pressed question row shows its own board and drawing alone, so
  // they wait while one is pressed, and while a question of the coach is open (they would give the answer away). -----
  const rowPressed = whyOn && !side && !!shownMove && !isBook && !!lit && !coachQuestion;
  const hints = useHintArrows({ fen, enabled: !rowPressed && !coachQuestion });
  useHintKeys();

  // ----- full analysis of this game -----
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // the engine reviewing this game in the background (a game just played, resigned or added by hand): no second check here
  const checkingElsewhere = useRun((s) => (s.status === 'running' || s.status === 'paused') && !!s.progress?.running.includes(game.id));
  const nextInLine = !checkingElsewhere && waitingForReview().includes(game.id);
  const [analyseError, setAnalyseError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function analyseNow() {
    setAnalyseError(null);
    setProgress({ done: 0, total: n + 1 });
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      // the engine settings decide; every engine works on this game, and its real time is saved with it
      const a = await analyseOneGame(game, { signal: ctrl.signal, onProgress: (done, total) => setProgress({ done, total }) });
      await saveAnalysis(a);
    } catch (e) {
      if (!ctrl.signal.aborted) setAnalyseError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }

  // ----- moving pieces (or clicking an engine row) opens a side line from the position on the board -----
  function tryMove(from: string, to: string, promotion?: string) {
    if (coachRef.current?.ownerMove(fen, from + to + (promotion ?? ''))) return;
    const m = applyMove(fen, from, to, promotion);
    if (!m) {
      playSound('error');
      return;
    }
    setLit(null);
    if (side) setSide({ ...side, kind: 'idea', moves: [...side.moves.slice(0, side.idx), m], idx: side.idx + 1 });
    else setSide({ basePly: ply, kind: 'idea', moves: [m], idx: 1 });
  }

  function playLine(atPly: number, line: string[], kind: SideLine['kind']) {
    let f = fenAt(atPly);
    const out: SideMove[] = [];
    for (const u of line) {
      const m = applyMove(f, u.slice(0, 2), u.slice(2, 4), u[4]);
      if (!m) break;
      out.push(m);
      f = m.fen;
    }
    if (out.length) {
      setLit(null);
      setSide({ basePly: atPly, kind, moves: out, idx: 0 });
    }
  }

  const step = useCallback(
    (d: number | 'first' | 'last') => {
      if (side) {
        const max = side.moves.length;
        const idx = d === 'first' ? 0 : d === 'last' ? max : Math.max(0, Math.min(max, side.idx + d));
        setSide({ ...side, idx });
      } else {
        setPly(d === 'first' ? 0 : d === 'last' ? n : ply + d);
      }
    },
    [side, ply, n, setPly],
  );

  function onCoachAction(a: CoachAction) {
    if (a.type === 'go_to_move') {
      setPly(a.ply);
      setCoachDraw(null);
    } else if (a.type === 'show_line') {
      const ms: SideMove[] = a.moves.map((m) => ({ uci: m.uci, san: m.san, fen: m.fen, from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) }));
      setCoachDraw(null);
      setLit(null);
      setSide((prev) => {
        if (a.basePly !== undefined && fenAt(a.basePly) === a.startFen) return { basePly: a.basePly, kind: 'coach', moves: ms, idx: 0, title: a.title };
        if (prev) {
          const at = prev.idx === 0 ? fenAt(prev.basePly) : prev.moves[prev.idx - 1].fen;
          if (at === a.startFen) return { ...prev, kind: 'coach', moves: [...prev.moves.slice(0, prev.idx), ...ms], title: a.title };
        }
        return prev;
      });
    } else if (a.type === 'draw') {
      const shapes: BoardShape[] = [
        ...a.arrows.map((x) => ({ orig: x.from, dest: x.to, brush: x.color })),
        ...a.squares.map((x) => ({ orig: x.square, brush: x.color, label: x.label })),
      ];
      setCoachDraw({ fens: a.fens, shapes });
    } else if (a.type === 'clear_drawings') {
      setCoachDraw(null);
    }
  }

  function coachGoTo(p: number | undefined, f: string | undefined) {
    if (p !== undefined && (f === undefined || fenAt(p) === f)) return setPly(p);
    if (side && f) {
      const i = side.moves.findIndex((m) => m.fen === f);
      if (i >= 0) return setSide({ ...side, idx: i + 1 });
      if (fenAt(side.basePly) === f) return setSide({ ...side, idx: 0 });
    }
    if (p !== undefined) setPly(p);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowUp' || e.key === 'Home') step('first');
      else if (e.key === 'ArrowDown' || e.key === 'End') step('last');
      else if (e.key === 'f') setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      else if (e.key === 'Escape' && side) setSide(null);
      else if (e.key === 'Escape' && lit) setLit(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, side, lit]);

  // the bookmark of the position on the board (the Save tool)
  const savedMark = useApp((s) => s.bookmarks.find((b) => samePosition(b.fen, fen)));
  const saveBookmark = useApp((s) => s.saveBookmark);
  const removeBookmark = useApp((s) => s.removeBookmark);

  if (!parsed) {
    return (
      <Page title="This game could not be read">
        <EmptyState title="Something in this game's record is broken" action={<Link to="/games"><Button icon={ArrowLeft}>Back to games</Button></Link>} />
      </Page>
    );
  }

  // ----- what to show -----
  const event = !side && analysis && ply > 0 ? analysis.ledger.find((e) => e.ply === gamePly) : undefined;
  const special = rec ? specialByPly.get(rec.ply) : undefined;
  const bookName = bookMoves[Math.max(0, (side ? side.basePly : ply) - 1)]?.name;

  // the lit row: its own board and drawing (only its colour), never while a line is played out or the coach asks
  const litRow = !side && shownMove && lit && !coachQuestion ? rows.find((r) => r.q === lit) : undefined;
  // its "before" board is the position he is to move in: before his move, or after theirs
  const litView = litRow && shownMove ? litBoard(litRow, whyState.why, theirTurnCard ? shownMove.fenAfter : shownMove.fenBefore, litStep) : null;
  const boardFen = litView ? litView.fen : fen;
  const onGameBoard = samePosition(boardFen, fen);

  let lastMove: [string, string] | undefined;
  if (side && side.idx > 0) lastMove = [side.moves[side.idx - 1].from, side.moves[side.idx - 1].to];
  else if (side && side.basePly > 0) lastMove = [moves[side.basePly - 1].uci.slice(0, 2), moves[side.basePly - 1].uci.slice(2, 4)];
  else if (!side && ply > 0) lastMove = [moves[ply - 1].uci.slice(0, 2), moves[ply - 1].uci.slice(2, 4)];
  if (litView?.on === 'before' && !theirTurnCard) lastMove = ply >= 2 ? [moves[ply - 2].uci.slice(0, 2), moves[ply - 2].uci.slice(2, 4)] : undefined;
  if (litView?.on === 'afterTry' && litView.move) lastMove = [litView.move.slice(0, 2), litView.move.slice(2, 4)];
  if (litView?.on === 'afterBest' && whyState.why) lastMove = [whyState.why.best.slice(0, 2), whyState.why.best.slice(2, 4)];

  // the score bar: the saved analysis on the game's moves, else the engine's top line for the position on the board
  const first = recByPly.get(num.firstPly);
  const startWhiteWin = first ? (first.color === 'white' ? first.winBefore : 100 - first.winBefore) : 50;
  let whiteWin: number | undefined;
  let mate: number | undefined;
  if (!side && analysis) whiteWin = ply === 0 ? startWhiteWin : recByPly.get(gamePly)?.whiteWinAfter;
  else if (engineLines.length) {
    const top = engineLines[0];
    whiteWin = sideToMove(fen) === 'white' ? top.win : 100 - top.win;
    mate = top.mate !== undefined ? (sideToMove(fen) === 'white' ? top.mate : -top.mate) : undefined;
  } else if (new Chess(fen).isCheckmate()) whiteWin = sideToMove(fen) === 'white' ? 0 : 100;
  // a lit question can put another position on the board, and the bar goes with it
  const barWin = litView ? litWin(litView.on, whiteWin, theirTurnCard ? whiteWin : rec && (rec.color === 'white' ? rec.winBefore : 100 - rec.winBefore)) : whiteWin;

  const shapes: BoardShape[] = [];
  if (litView) shapes.push(...litView.shapes);
  else {
    if (side && side.kind !== 'idea' && side.idx < side.moves.length) {
      const m = side.moves[side.idx];
      shapes.push({ orig: m.from, dest: m.to, brush: side.kind === 'best' || side.kind === 'course' ? 'green' : 'red' });
    }
    if (coachDraw) shapes.push(...coachShapesFor(coachDraw, fen));
  }

  // the move's mark: a coloured square and a badge in its corner, on the game's own board
  const highlights: BoardHighlight[] = [];
  let badge: BoardBadge | null = null;
  if (shownMove && (rec || isBook) && onGameBoard) {
    const dest = shownMove.uci.slice(2, 4);
    const sqColor = squareColorFor(rec?.label, special, isBook);
    if (sqColor) highlights.push({ square: dest, color: sqColor });
    badge = badgeFor(dest, rec?.label, special, isBook);
  }
  if (litView) highlights.push(...litView.highlights);

  // "Play the line": the punishing line of a costly move, else the saved best line from before the move
  const punishLine = rec && !isBook ? (event?.refutation?.length ? event.refutation : rec.refutation) : undefined;
  const bestLine = rec && !isBook ? (rec.lines?.[0]?.pv?.length ? rec.lines[0].pv : rec.bestUci ? [rec.bestUci] : undefined) : undefined;
  const lineToPlay: { at: number; line: string[]; kind: SideLine['kind'] } | null = rec && rec.loss >= 10 && punishLine?.length
    ? { at: ply, line: punishLine, kind: 'punish' }
    : bestLine?.length ? { at: ply - 1, line: bestLine, kind: 'best' } : null;

  // clocks
  const hasClocks = moves.some((m) => m.clock !== undefined);
  const clockOf = (c: Color): number | undefined => {
    const upto = side ? side.basePly : ply;
    for (let i = upto - 1; i >= 0; i--) if (moves[i].color === c && moves[i].clock !== undefined) return moves[i].clock;
    return game.baseSeconds || undefined;
  };
  const toMove = sideToMove(fen);
  const coachBoard: BoardStateMsg = side
    ? { fen, ply: side.basePly, inSideLine: side.idx > 0, sideLine: side.moves.slice(0, side.idx).map((m) => m.san) }
    : { fen, ply, inSideLine: false };

  const material = materialOf(boardFen);
  const whoMoved = shownMove?.color === game.playerColor ? 'your' : 'their';
  const litTag = litView
    ? litView.on === 'before' ? (theirTurnCard ? 'Your turn' : `Before ${whoMoved} move`)
      : litView.on === 'afterPlayed' ? `After ${whoMoved} move`
        : litView.on === 'afterTry' ? (litView.label ?? 'If you play it') : 'After the best move'
    : null;
  const playerBar = (c: Color, withTag: boolean) => {
    const isPlayer = c === game.playerColor;
    return (
      <PlayerBar
        color={c}
        name={isPlayer ? game.playerName : game.opponentName}
        rating={isPlayer ? game.playerRating : game.opponentRating}
        you={isPlayer}
        material={material[c]}
        tag={withTag && litTag && litRow ? (
          <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: `var(--color-${toneOf(litRow.q) === 'red' ? 'bad' : toneOf(litRow.q) === 'blue' ? 'info' : 'good'})` }} data-lit-tag>{litTag}</span>
        ) : undefined}
        clock={hasClocks ? clockText(clockOf(c)) : undefined}
        clockLive={!side && toMove === c && ply < n}
      />
    );
  };

  const top: Color = orientation === 'white' ? 'black' : 'white';
  const basePly = side ? side.basePly : ply;
  // a bookmark keeps the game's own ply (its "Open the game" link is ?ply=), and names the game's own move number
  const baseGamePly = num.gamePly(basePly);
  const bookmarkLabel = `${side ? 'A side line from your game' : 'Your game'} against ${game.opponentName}, ${basePly === 0 ? 'the start' : `move ${Math.ceil(baseGamePly / 2)}`}`;
  function toggleBookmark() {
    if (savedMark) return void removeBookmark(savedMark.id);
    const now = Date.now();
    void saveBookmark({ id: `bm-${now}-${Math.floor(Math.random() * 1e6)}`, fen, createdAt: now, label: bookmarkLabel, source: 'game', gameId: game.id, ply: baseGamePly, orientation });
  }

  const resultWord = game.result === 'win' ? 'You won' : game.result === 'loss' ? 'You lost' : 'Draw';
  // the Game report is in the panel at the start, or while the player goes through one of its counts
  const reportShown = !side && (ply === 0 || reportPinned) && !!report;

  // ----- the right panel -----
  const moveSection = side ? (
    <div data-side-line>
      <div className="flex items-center gap-2">
        <span className="truncate text-[15px] font-semibold">{side.kind === 'coach' ? (side.title || SIDE_TITLE.coach) : SIDE_TITLE[side.kind]}</span>
        <button type="button" className={cx(PANEL_SMALL_GOLD, 'ml-auto')} onClick={() => setSide(null)}>
          <Undo2 size={14} aria-hidden /> Back to the game
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {side.moves.map((m, i) => (
          <button key={i} type="button" onClick={() => setSide({ ...side, idx: i + 1 })}
            className={cx('rounded-md px-2 py-1 text-[15px]', side.idx === i + 1 ? 'bg-raised font-semibold ring-1 ring-accent/50' : 'text-muted hover:bg-raised')}>
            {movePrefix(i === 0 ? baseFen : side.moves[i - 1].fen, i === 0)}{m.san}
          </button>
        ))}
      </div>
    </div>
  ) : ply === 0 ? null : (
    <div className="flex flex-wrap items-center gap-2" data-move>
      <span className="text-[17px] font-bold">{moves[ply - 1].moveNumber}{moves[ply - 1].color === 'white' ? '.' : '…'} {moves[ply - 1].san}</span>
      {/* whose questions these are: after their move it is his turn; on his own move, his move is judged */}
      <span data-whose className="text-sm font-medium text-muted"
        title={moves[ply - 1].color === game.playerColor ? 'The questions look at your move: what it allowed, what it threatens, and what was better.' : 'Their move is played. The questions are yours now: their threat, your chance, your best move.'}>
        {moves[ply - 1].color === game.playerColor ? 'Your move' : 'Your turn'}
      </span>
      {/* one mark, as on the board, the move list and the report: book, then Brilliant or Great, then the plain mark */}
      {isBook ? <MarkPill info={BOOK_INFO} title={`A known opening move${bookName ? `: ${bookName}` : ''}.`} />
        : rec && special ? <MarkPill info={SPECIAL_INFO[special]} title={markReason(rec, special)} />
        : rec?.label && <MarkPill info={LABEL_INFO[rec.label]} title={rec.label === 'miss' || rec.drawnEnd ? markReason(rec) : undefined} />}
      {lineToPlay && !coachQuestion && (
        <button type="button" data-play-line className={cx(PANEL_SMALL_GOLD, 'ml-auto')} onClick={() => playLine(lineToPlay.at, lineToPlay.line, lineToPlay.kind)}>
          <Play size={13} aria-hidden /> Play the line
        </button>
      )}
    </div>
  );

  const analyseBox = !analysis ? (
    <div className="mt-2" data-analyse>
      {progress ? (
        <ProgressBar value={progress.done} max={progress.total}
          label={<><span>{progress.done >= progress.total ? 'Looking closer at the key moments…' : 'The engine is looking at every position…'}</span><span className="tabular">{Math.round((100 * progress.done) / Math.max(1, progress.total))}%</span></>} />
      ) : checkingElsewhere || nextInLine ? (
        <p className="flex items-center gap-2 text-sm text-muted" data-checking>
          <Loader2 size={14} className="shrink-0 animate-spin" aria-hidden />
          {checkingElsewhere ? 'The engine is checking this game. The marks appear when it is done.' : 'The engine checks this game next, after the games it is on now.'}
        </p>
      ) : (
        <button type="button" className={PANEL_SMALL} onClick={analyseNow} title="The engine checks every move and marks your mistakes. It takes about a minute."><Cpu size={14} aria-hidden /> Analyse this game</button>
      )}
      {analyseError && <p className="mt-1 text-sm text-bad">{analyseError}</p>}
    </div>
  ) : progress ? <div className="mt-2"><ProgressBar value={progress.done} max={progress.total} /></div> : null;

  // at the start of a checked game the report says it all, and there is nothing over it
  const above = !!side || ply > 0 || !analysis || !!progress || !!left;
  const panel = (
    <SidePanel
      tall
      back={{ to: '/games', label: 'My games' }}
      title={resultWord}
      badge={(
        <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
          <span data-origin className="shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-xs">{gameLabel(game)}</span>
          <span className="truncate">{formatTimeControl(game)} · {formatDate(game.playedAt)}</span>
        </span>
      )}
      right={(
        <MoreMenu items={[
          { label: 'Go through it with the coach', icon: <GraduationCap size={15} aria-hidden />, onClick: () => navigate(lessonLink(game.id)), hidden: !analysis },
          { label: 'Open on chess.com', icon: <ExternalLink size={15} aria-hidden />, href: game.url, hidden: !game.url },
          { label: 'Game report', icon: <FileText size={15} aria-hidden />, onClick: () => setPly(0), hidden: !report },
        ]} />
      )}
      // the move on the board and what can be done with it: always in view
      under={above && (
        <>
          {moveSection}
          {!side && analyseBox}
          {left && !side && ply === 0 && <CourseLine left={left} onGo={() => setPly(left.ply)} />}
          {left && !side && ply === left.ply && !coachQuestion && <CourseNote left={left} onShow={() => playLine(ply - 1, left.rest, 'course')} />}
        </>
      )}
      moves={(
        <MovesPart
          moves={moves.map((m, i) => ({ ply: m.ply, san: m.san, label: recByPly.get(m.ply)?.label, special: specialByPly.get(m.ply), book: bookMoves[i]?.book }))}
          current={num.gamePly(side ? side.basePly : ply)}
          onSelect={(p) => setPly(num.stepOf(p))}
        />
      )}
      controls={side
        ? <StepButtons at={side.idx} last={side.moves.length} go={(idx) => setSide({ ...side, idx })} />
        : <StepButtons at={ply} last={n} go={setPly} />}
      // closed until he opens it (or a ?coach= link he followed)
      foot={(
        <CoachSection open={coachOpen} onOpen={() => setCoachOpen(true)}>
          <BoardTalk
            ref={coachRef}
            mode="review"
            keep={game.id}
            gameId={game.id}
            board={coachBoard}
            hello="Ask me about this game. I see the same board as you."
            questions={gameQuestions({ start: !side && ply === 0, result: game.result, mine: shownMove?.color === game.playerColor, label: rec?.label })}
            onAction={onCoachAction}
            onGoTo={coachGoTo}
            onQuestion={setCoachQuestion}
            onClose={() => { setCoachOpen(false); setCoachDraw(null); setCoachQuestion(false); }}
          />
        </CoachSection>
      )}
    >
      {reportShown && report ? (
        <div className="border-b border-line p-2">
          <Link to={lessonLink(game.id)} className={cx(PANEL_GOLD, 'mb-2 h-11')} data-lesson-link
            title="The coach stops at the moments that mattered and asks before it tells. Works without a key.">
            <GraduationCap size={18} aria-hidden /> Go through it with the coach
          </Link>
          <GameReportCard
            report={report}
            youName={game.playerName}
            themName={game.opponentName}
            youFirst
            ply={gamePly}
            phases={phases}
            full={reportFull}
            onFull={setReportFull}
            onGo={(p, stay) => { setPly(num.stepOf(p)); if (stay) setReportPinned(true); }}
          />
        </div>
      ) : coachQuestion ? (
        <HiddenWhileAsked />
      ) : !side && ply > 0 && (isBook || whyOn) ? (
        <div className={WHY_PART}>
          {isBook ? (
            <>
              <p className="px-2 py-1 text-[15px] text-muted">A known opening move{bookName ? `: ${bookName}` : ''}.</p>
              {doubt && (
                <p className="px-2 pb-1 text-[15px]" data-book-doubt>
                  The engine calls it <span className="font-semibold" style={{ color: doubt.color }}>{doubt.mark}</span>: it gives away {doubt.points} points of winning chance.
                </p>
              )}
              {engineChoice && (
                <p className="px-2 pb-1 text-[15px]" data-book-engine>
                  The engine prefers <span className="font-semibold">{engineChoice}</span> here.
                </p>
              )}
            </>
          ) : (
            <QuestionRows rows={rows} lit={lit} step={litStep} onLit={(q, n) => { setLit(q); setLitStep(n ?? 0); }} waiting={whyState.waiting}
              note={whyState.problem} />
          )}
        </div>
      ) : null}

      {/* the report looks at the whole game: the lines of one position come when he steps to a move */}
      {!reportShown && !coachQuestion && (
        <>
          {engineOn && (
            <div className={PANEL_PART}>
              <EngineBox fen={fen} lines={engineLines} thinking={thinking}
                onPick={(u) => tryMove(u.slice(0, 2), u.slice(2, 4), u[4])} gameId={game.id} saved={useSaved} />
            </div>
          )}
          {/* what players worldwide play from this position; the move played next in this game is marked */}
          <WorldMoves fen={fen} onPick={(u) => tryMove(u.slice(0, 2), u.slice(2, 4), u[4])}
            mark={!side && ply < n ? { uci: moves[ply].uci, san: moves[ply].san, label: 'played' } : undefined} />
        </>
      )}
    </SidePanel>
  );

  const rail = (
    <BoardTools rail>
      <RailButton icon={savedMark ? <BookmarkCheck size={17} /> : <BookmarkIcon size={17} />} name="Save" on={!!savedMark}
        title={savedMark ? 'Saved in Bookmarks. Press to remove it.' : 'Save this position to look at later'} onClick={toggleBookmark} />
      <RailButton icon={<Repeat2 size={17} />} name="Flip" keyHint="F" title="Flip the board (F)" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')} />
      <RailLine />
      {/* the analysis board's tools, in its order */}
      <RailButton icon={<Cpu size={17} />} name="Engine" on={engineOn} onClick={() => setEngineOn(!engineOn)}
        title={engineOn ? 'Turn the engine off: hide its lines' : 'Turn the engine on: its best lines for the position on the board'} />
      <HintToggles size="sm" rail waiting={hints.waiting} problem={hints.problem} />
      <RailButton icon={<Lightbulb size={17} />} name="Why?" on={whyOn} onClick={() => { setWhyOn(!whyOn); setLit(null); }}
        title={whyOn ? 'Hide the three questions (Threat?, Chance?, Better?)' : 'Show the three questions: why the move was good or bad'} />
      <RailLine />
      <div className="relative">
        <RailButton icon={<span className="text-base leading-none">ⓘ</span>} name="Key" on={keyOpen} title="What the colours mean" onClick={() => setKeyOpen((o) => !o)} />
        {keyOpen && <ColourKey onClose={() => setKeyOpen(false)} />}
      </div>
      <FullScreenTile />
    </BoardTools>
  );

  return (
    <BoardFrame
      rail={rail}
      evalBar={(
        <div className={cx('flex w-full transition-opacity', barWin === undefined && !coachQuestion && !litView && 'opacity-30')}>
          <EvalBar whiteWin={barWin} orientation={orientation} mate={onGameBoard ? mate : undefined} off={coachQuestion || (!!litView && barWin === undefined)} />
        </div>
      )}
      top={playerBar(top, true)}
      bottom={playerBar(orientation, false)}
      onWheelStep={(d) => step(d)}
      board={(
        <Board
          fen={boardFen}
          orientation={orientation}
          lastMove={lastMove}
          movable={onGameBoard ? 'both' : 'none'}
          onMove={tryMove}
          shapes={withHints(shapes, hints.shapes)}
          highlights={highlights}
          badge={badge}
        />
      )}
      side={panel}
    />
  );
}
