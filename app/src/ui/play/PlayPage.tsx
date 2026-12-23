// The Play page (/play): what shows before a game (BeforeGame.tsx), then the game against the bot in the shared board
// frame (ui/frame), as on the game review: the board tools on the left, the board between the two player bars with their
// clocks, and on the right a panel with the game at the top, the messages and the questions in the middle, the moves, and
// the game's buttons at the bottom.
// Two kinds of game: a normal one with a clock, and one with the coach (`withCoach`), who stops it at a mistake.
// The game is saved after every move (ui/play/paused.ts). Leaving it (another page, another tab, closing the browser)
// pauses it: the clocks stop and the bot waits; it shows as "Paused" in My games and opens again exactly as it was.
// A finished game is saved in My games and reviewed by the engine at once (never the coach).
import { useCallback, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  Bookmark as BookmarkIcon, BookmarkCheck, Bot, Eye, Flag, GraduationCap, Loader2, Play, Repeat2, RotateCcw, Search,
  SlidersHorizontal, Undo2, type LucideIcon,
} from 'lucide-react';
import type { CheckKind, Color, GameRecord, Result } from '../../contracts/types';
import { EnginePool, botMove } from '../../core';
import { followBook } from '../../core/openings';
import { coachApi } from '../../coach/api';
import type { PlayContext } from '../../coach/protocol';
import { habitFacts, spotCounts, type SpotCounts } from '../../coach/brain/habits';
import type { LessonWords } from '../../coach/brain/lesson';
import { lessonMoments, momentInPlay, type LessonMoment } from '../../coach/brain/moments';
import { isStyle, talker, type Style } from '../../coach/brain/talk';
import { moveTold } from '../../coach/brain/lesson';
import { lessonLink } from '../../coach/lesson/address';
import { arrowMove } from '../../coach/lesson/board';
import { saidMemory } from '../../coach/lesson/said';
import { useGameCoach } from '../../coach/lesson/useGameCoach';
import type { BoardShape } from '../board/Board';
import { ChangeLegend } from '../train/vision/ChangeLegend';
import { VISION_TITLE, changeLegend, changeShapes } from '../train/vision/marks';
import { useVisionOverlay } from '../train/vision/VisionToggle';
import { pictureOf } from '../../core/vision';
import { LOOK_ORDER } from '../../eval/vision';
import { useApp, type GoneWhy } from '../../store/useApp';
import { useBook } from '../../store/book';
import { holdGame } from './gameLock';
import { verifyMoves } from '../../store/visionChecks';
import { evenLevel } from '../../eval';
import { Board } from '../board/Board';
import { badgeFor } from '../board/labels';
import { playSound } from '../board/sounds';
import { BoardTools, RailButton, RailLine } from '../board/BoardTools';
import { HintToggles, useHintArrows, useHintKeys, withHints } from '../hints';
import { inputFromMoves } from '../../why/views';
import { cachedLook, type Look } from '../../why/why';
import { useWhy } from '../why/useWhy';
import { WHY_PART, WhyButton, WhyLines } from '../why/WhyPanel';
import { Badge, Button, Page, ProgressBar, cx } from '../kit';
import { FullScreenTile } from '../frame/FullScreenTile';
import { samePosition } from '../bookmarks/BookmarkButton';
import { takeBackLine, takeBackOf, type PlyLog } from './takeBack';
import { LooksNotes, useLooks } from '../simple/LooksToggle';
import { LooksStopCard } from '../simple/LooksStopCard';
import { looksShapes } from '../simple/looksOnBoard';
import { LOOKS_TITLE, LOOK_DOT, LOOK_LINES, looksAfterMove, looksOnPosition } from '../../simple/looks';
import { isUnsafeCheck, lineOfCheck } from '../../framework/lines';
import { FrameworkSide, FrameworkUnder } from '../framework/Framework';
import { TalkMenu } from '../lesson/TalkMenu';
import { CoachBox, CoachStatus, CoachStop, CoachSummary } from './CoachBeside';
import { answerText, attemptsFor, freshNet, holdsNow, netAfterMove, punishOf, shownNow, type NetMemory, type StopRecord } from './safetyNet';
import { useGameTalk } from './useGameTalk';
import { useOpponentsLoss } from './useOpponentsLoss';
import { canMate, firstPlyOf, formatClock, other, sleep, splitUci, turnOf } from './helpers';
import {
  KIND_NAME, RESIGNED_TEXT, botNameOf, clocksAt, gameRecordOf, pausedGameOf, restoreGame, runningOnOpen,
  type Clocks, type Ending, type GameSetup, type LooksStop, type NetCard, type PausedGame, type PlayedMove, type RestoredGame,
} from './paused';
import { ResignBox } from './ResignBox';
import { Broken, Elsewhere, PausedNote, Setup } from './BeforeGame';
import { loadSetup, resolveSetup, setupFromLink, startFrom, storeSetup, type SetupChoice } from './setup';
import { useSessionKeys } from '../kit/keys';
import { analyseOneGame } from '../analyse/oneGame';
import { reviewSoon } from '../analyse/reviewSoon';
import { BoardFrame } from '../frame/BoardFrame';
import { PlayerBar } from '../frame/PlayerBar';
import { MovesPart } from '../frame/MovesPart';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART, SidePanel } from '../frame/SidePanel';
import { materialOf } from '../frame/material';

// ---------------- before the game (BeforeGame.tsx) ----------------

/** A game to open: a new one from the set-up, or a paused one exactly as it was (`resume`). */
interface OpenGame { setup: GameSetup; key: string; resume?: PausedGame; restored?: RestoredGame }

/** A paused game ready to open, or null when its moves no longer play (a damaged record). */
function openPaused(p: PausedGame): OpenGame | null {
  const restored = restoreGame(p);
  return restored ? { setup: restored.setup, key: p.id, resume: p, restored } : null;
}

export default function PlayPage() {
  const [params, setParams] = useSearchParams();
  const paused = useApp((s) => s.paused);
  const removePaused = useApp((s) => s.removePaused);
  // Continue in My games: /play?resume=<id> opens that game. A damaged one says so, with Delete.
  const [opening] = useState(() => {
    const id = params.get('resume');
    const p = id ? useApp.getState().paused.find((x) => x.id === id) : undefined;
    return p ? { p, game: openPaused(p) } : null;
  });
  const [broken, setBroken] = useState<PausedGame | null>(opening && !opening.game ? opening.p : null);
  // the game left the board because another tab has it open, ended it or deleted it
  const [elsewhere, setElsewhere] = useState<GoneWhy | 'busy' | null>(null);
  // the address keeps no ?resume=: a reload shows the note, not a game that may be over by then
  useEffect(() => {
    if (!params.has('resume')) return;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('resume');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fenParam = params.get('fen');
  const from = useMemo(() => startFrom(fenParam), [fenParam]);
  // the set-up shows though a game is paused: after "Start a new game" on the note, or when a link brings a position to play from
  const [fresh, setFresh] = useState(from.custom);
  const theirs = useOpponentsLoss();
  const [choice, setChoice] = useState<SetupChoice>(() => setupFromLink(params, loadSetup(evenLevel(theirs))));
  const change = (p: Partial<SetupChoice>) => {
    const next = { ...choice, ...p };
    setChoice(next);
    storeSetup(next);
  };

  const [game, setGame] = useState<OpenGame | null>(() => opening?.game ?? null);
  const newGame = (setup: GameSetup) => setGame({ setup, key: `new-${Date.now()}` });
  const start = () => newGame(resolveSetup(choice, from.fen));
  const resume = (p: PausedGame) => {
    const g = openPaused(p);
    if (g) setGame(g);
    else setBroken(p);
  };

  if (game) {
    return (
      <PlayGame
        key={game.key}
        setup={game.setup}
        resume={game.resume}
        restored={game.restored}
        // a new game with the same set-up (for a game opened from My games, that game's own)
        onAgain={() => (game.resume ? newGame(game.setup) : start())}
        // back to the note when a game is paused (the one just left, or an older one), otherwise to the set-up
        onSetup={() => {
          setGame(null);
          setFresh(false);
        }}
        onGone={(why) => {
          setGame(null);
          setElsewhere(why);
        }}
      />
    );
  }
  return (
    <Page title="Play" subtitle="A game against the computer.">
      {elsewhere ? <Elsewhere why={elsewhere} onOk={() => setElsewhere(null)} />
        : broken ? <Broken onDelete={() => { void removePaused(broken.id).catch(() => {}); setBroken(null); }} onLater={() => setBroken(null)} />
        : paused.length > 0 && !fresh ? <PausedNote games={paused} onContinue={resume} onNew={() => setFresh(true)} />
        : <Setup choice={choice} theirs={theirs} from={from} onChange={change} onStart={start} />}
    </Page>
  );
}

// ---------------- the game ----------------

const now = () => performance.now();

/** A chess.js game with every move of the restored game played again (take-backs and repetitions need the history). */
function chessOf(startFen: string, r: RestoredGame | undefined): Chess {
  const c = new Chess(startFen);
  for (const m of r?.moves ?? []) c.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
  return c;
}

function PlayGame({ setup, resume, restored, onAgain, onSetup, onGone }: {
  setup: GameSetup;
  /** A paused game opened again: it goes on exactly as it was (`restored`: the same game, ready to play). */
  resume?: PausedGame;
  restored?: RestoredGame;
  onAgain: () => void;
  onSetup: () => void;
  /** The game cannot go on here: another tab has it open, ended it or deleted it. */
  onGone: (why: GoneWhy | 'busy') => void;
}) {
  const { base, inc, playerColor, level, startFen, withCoach } = setup;
  const botColor = other(playerColor);
  const navigate = useNavigate();
  const settings = useApp((s) => s.settings);
  const addGames = useApp((s) => s.addGames);
  const savedGames = useApp((s) => s.games);
  const savedAnalyses = useApp((s) => s.analyses);
  const saveAnalysis = useApp((s) => s.saveAnalysis);
  const saveSettings = useApp((s) => s.saveSettings);
  const saveCheckAttempts = useApp((s) => s.saveCheckAttempts);
  const savePaused = useApp((s) => s.savePaused);
  const removePaused = useApp((s) => s.removePaused);
  const unsavePaused = useApp((s) => s.unsavePaused);
  /** This game's own id while it is not over (the paused game's), and when it started. */
  const gameId = useRef(resume?.id ?? `play-${Date.now()}`);
  const startedAt = useRef(resume?.startedAt ?? Date.now());
  const practiceId = useRef(restored?.practiceId ?? `practice-${Date.now()}`);
  // One tab at a time plays a game (gameLock.ts): until this tab holds it nothing is saved, so a second tab that opens
  // the same game never writes over the first; it says "This game is open in another tab" instead (review G2).
  const owned = useRef(false);
  const goneRef = useRef(onGone);
  goneRef.current = onGone;
  useEffect(() => holdGame(gameId.current, () => goneRef.current('busy'), () => { owned.current = true; }), []);
  // ended or deleted in another tab, or everything deleted there: the game leaves the board and is not saved again
  const goneWhy = useApp((s) => s.goneElsewhere[gameId.current] ?? (s.wipedElsewhere >= startedAt.current ? 'wiped' : null));
  useEffect(() => {
    if (goneWhy) goneRef.current(goneWhy);
  }, [goneWhy]);

  const chess = useRef<Chess>(null as unknown as Chess);
  if (!chess.current) chess.current = chessOf(startFen, restored);
  const firstPly = useMemo(() => firstPlyOf(startFen), [startFen]);
  const [fen, setFen] = useState(restored?.fen ?? startFen);
  const [moves, setMoves] = useState<PlayedMove[]>(restored?.moves ?? []);
  // The clocks start stopped: they run once the page shows the game (the effect "leaving and coming back" below).
  const clocks = useRef<Clocks>({
    white: restored?.clocks.white ?? base * 1000, black: restored?.clocks.black ?? base * 1000, running: null, since: now(),
  });
  /** True while the game is away (another tab, another page): the clocks stand still and the bot waits. */
  const awayRef = useRef(true);
  const [away, setAway] = useState(true);
  /** The clock that was running when the game went away: it runs again when the game is back. */
  const frozenSide = useRef<Color | null>(restored ? runningOnOpen(restored, useLooks.getState().on) : turnOf(startFen));
  const [, setTick] = useState(0);
  const [ending, setEnding] = useState<Ending | null>(null);
  const endingRef = useRef<Ending | null>(null);
  const [botError, setBotError] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  /** Every ply played, with the position and both clocks just before it (for taking moves back). */
  const plyLog = useRef<PlyLog[]>(restored?.plyLog ?? []);
  /** Moves the player took back in a normal game: such a game does not count in their progress. */
  const [takebacks, setTakebacks] = useState(restored?.takebacks ?? 0);

  const turn = turnOf(fen);
  const left = (c: Color) => {
    const k = clocks.current;
    return k.running === c ? k[c] - (now() - k.since) : k[c];
  };
  // A game with the coach has no clock: nobody runs out of time.
  const noClock = withCoach;

  const finish = useCallback((e: Omit<Ending, 'endedAt'>, sound: boolean) => {
    if (endingRef.current) return;
    const k = clocks.current;
    if (k.running) {
      k[k.running] = Math.max(0, k[k.running] - (now() - k.since));
      k.running = null;
    }
    const full: Ending = { ...e, endedAt: Date.now() };
    endingRef.current = full;
    setEnding(full);
    // The result sound, a moment after the last move's own sound (sooner when no move was just played).
    window.setTimeout(() => playSound(e.result), sound ? 150 : 450);
  }, []);

  const winFor = (c: Color) => (c === playerColor ? 'win' : 'loss') as Result;
  const pgnWin = (c: Color) => (c === 'white' ? '1-0' : '0-1') as '1-0' | '0-1';
  const name = (c: Color) => (c === 'white' ? 'White' : 'Black');

  const flag = useCallback((c: Color) => {
    const winner = other(c);
    if (!canMate(chess.current.fen(), winner)) {
      finish({ result: 'draw', termination: 'insufficient', pgnResult: '1/2-1/2', text: `Draw. ${name(c)} ran out of time, but ${name(winner)} could not checkmate.` }, true);
    } else {
      finish({
        result: winFor(winner), termination: 'timeout', pgnResult: pgnWin(winner),
        text: c === playerColor ? 'You ran out of time. The bot wins.' : 'The bot ran out of time. You win.',
      }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish, playerColor]);

  /** Play a move for the side to move. Returns false if it was not played. */
  const applyMove = useCallback((from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (endingRef.current) return false;
    const c = chess.current;
    const mover: Color = c.turn() === 'w' ? 'white' : 'black';
    const t = now();
    const k = clocks.current;
    const remaining = noClock ? 0 : k.running === mover ? k[mover] - (t - k.since) : k[mover];
    if (!noClock && remaining <= 0) {
      flag(mover);
      return false;
    }
    const fenBefore = c.fen();
    // Both clocks as they show just before this move (what a take-back puts back).
    const clocksBefore = { white: mover === 'white' ? remaining : k.white, black: mover === 'black' ? remaining : k.black };
    let mv;
    try {
      mv = c.move({ from, to, promotion });
    } catch {
      return false;
    }
    plyLog.current.push({ by: mover, fenBefore, clocksBefore });
    const after = remaining + inc * 1000;
    k[mover] = after;
    if (awayRef.current) {
      // the game is away: the other clock starts only when it is back
      k.running = null;
      frozenSide.current = other(mover);
    } else {
      k.running = other(mover);
      k.since = t;
    }
    const record: PlayedMove = {
      ply: firstPly + c.history().length - 1,
      san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''),
      fen: c.fen(),
      clock: Math.round(after / 100) / 10,
    };
    setMoves((m) => [...m, record]);
    setFen(c.fen());

    if (c.isCheckmate()) {
      finish({
        result: winFor(mover), termination: 'checkmate', pgnResult: pgnWin(mover),
        text: mover === playerColor ? 'Checkmate. You win.' : 'Checkmate. The bot wins.',
      }, false);
    } else if (c.isStalemate()) {
      finish({ result: 'draw', termination: 'stalemate', pgnResult: '1/2-1/2', text: `Draw by stalemate. ${name(other(mover))} has no legal move but is not in check.` }, false);
    } else if (c.isInsufficientMaterial()) {
      finish({ result: 'draw', termination: 'insufficient', pgnResult: '1/2-1/2', text: 'Draw. Neither side has enough pieces left to checkmate.' }, true);
    } else if (c.isThreefoldRepetition()) {
      finish({ result: 'draw', termination: 'repetition', pgnResult: '1/2-1/2', text: 'Draw. The same position came up three times.' }, true);
    } else if (c.isDrawByFiftyMoves()) {
      finish({ result: 'draw', termination: 'other', pgnResult: '1/2-1/2', text: 'Draw. Fifty moves each with nothing taken and no pawn moved.' }, true);
    }
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish, flag, firstPly, inc, playerColor, noClock]);

  // The clock display refreshes often, but the time itself always comes from timestamps.
  useEffect(() => {
    if (ending) return;
    const check = () => {
      const k = clocks.current;
      if (!noClock && k.running && left(k.running) <= 0) flag(k.running);
      setTick((x) => x + 1);
    };
    const id = window.setInterval(check, 100);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ending, flag]);

  // ----- leaving and coming back: the game pauses (ui/play/paused.ts) -----
  /** The game goes away: the running clock stops where it is and the bot waits. */
  const freeze = useCallback(() => {
    if (awayRef.current) return;
    awayRef.current = true;
    const k = clocks.current;
    frozenSide.current = k.running;
    if (k.running) {
      k[k.running] = Math.max(0, k[k.running] - (now() - k.since));
      k.running = null;
    }
    setAway(true);
  }, []);
  /** The game is back: the clock that was running runs again from where it stopped. */
  const thaw = useCallback(() => {
    if (!awayRef.current) return;
    awayRef.current = false;
    const k = clocks.current;
    if (!endingRef.current && frozenSide.current) {
      k.running = frozenSide.current;
      k.since = now();
    }
    frozenSide.current = null;
    setAway(false);
  }, []);
  /** The game as it stands, to be saved: null when there is nothing to keep (no move yet, or the game is over). */
  const snapshot = useRef<() => PausedGame | null>(() => null);
  const [saveTrouble, setSaveTrouble] = useState(false);
  /** Saves the game as it stands. `leaving`: the page may be closing, so the browser is asked to finish the save anyway. */
  const persist = useCallback((leaving: boolean) => {
    const p = snapshot.current();
    if (!p) return;
    savePaused(p, leaving ? { keepalive: true } : undefined).then(() => setSaveTrouble(false), () => setSaveTrouble(true));
  }, [savePaused]);
  // Another tab, another page of the app, or the browser closing: the game pauses where it is, and is saved as it stands.
  // (React's strict mode runs this twice when the page opens: thaw and freeze undo each other, so nothing changes.)
  useEffect(() => {
    const shown = () => document.visibilityState === 'visible';
    if (shown()) thaw();
    const onVisibility = () => {
      if (shown()) return thaw();
      freeze();
      persist(true);
    };
    const onPageHide = () => {
      freeze();
      persist(true);
    };
    const onPageShow = () => {
      if (shown()) thaw();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      freeze();
      persist(false);
    };
  }, [freeze, thaw, persist]);

  // The bot's engine lives as long as the game.
  const pool = useRef<EnginePool | null>(null);
  useEffect(() => {
    pool.current = new EnginePool(1);
    return () => {
      // The pool may have been replaced by a take-back: stop the one in use now.
      pool.current?.terminate();
      pool.current = null;
    };
  }, []);
  /** True while the bot's engine is searching (a take-back then stops that search). */
  const botThinking = useRef(false);
  /** Stops the bot's search at once: the engine has no "stop", so a fresh one takes its place. */
  function stopBotSearch() {
    if (!botThinking.current || !pool.current) return;
    botToken.current++;
    pool.current.terminate();
    pool.current = new EnginePool(1);
    botThinking.current = false;
  }
  useEffect(() => {
    if (ending) pool.current?.terminate();
  }, [ending]);

  // The bot moves when it is its turn, after a human-like pause. Its clock runs meanwhile.
  const botToken = useRef(0);
  // A paused game left while the player's last move was being checked: it is checked again when the game opens (below),
  // and the bot waits until then.
  const pending = !!restored?.checkPending;
  // With the coach: the bot waits while the engine checks the player's move and while the game is stopped.
  const [netChecking, setNetChecking] = useState(pending && withCoach);
  const [netStop, setNetStop] = useState<NetCard | null>(restored?.net?.stop ?? null);
  const netHold = withCoach && (netChecking || !!netStop);
  // Three looks (switch on, normal games): the bot waits while the engine checks a move of the player's that left a red
  // ring (Safe?), and while the "Before the bot answers" card is open. Switch off: nothing here changes anything.
  const looksOn = useLooks((s) => s.on);
  const [looksChecking, setLooksChecking] = useState(pending && !withCoach);
  const [looksStop, setLooksStop] = useState<LooksStop | null>(restored?.looksStop ?? null);
  const looksStopNow = looksOn && looksStop && looksStop.fen === fen ? looksStop : null;
  const looksHold = looksOn && (looksChecking || !!looksStopNow);
  // ...and the bot always waits while the game is away (another tab, another page)
  const hold = away || netHold || looksHold;
  useEffect(() => {
    if (ending || turn !== botColor || !pool.current || hold) return;
    const token = ++botToken.current;
    const p = pool.current;
    const t0 = now();
    const pause = 400 + Math.random() * 2100;
    (async () => {
      botThinking.current = true;
      try {
        const uci = await botMove(p, fen, level);
        if (token === botToken.current) botThinking.current = false;
        const wait = pause - (now() - t0);
        if (wait > 0) await sleep(wait);
        if (token !== botToken.current || endingRef.current || awayRef.current) return;
        const m = splitUci(uci);
        applyMove(m.from, m.to, m.promotion);
      } catch (e) {
        if (token !== botToken.current || endingRef.current) return;
        botThinking.current = false;
        setBotError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { botToken.current++; };
  }, [fen, turn, botColor, ending, level, applyMove, hold]);

  // ----- the player's thinking time (for the records of the stops) -----
  const myTurn = !ending && turn === playerColor;
  const thinkStart = useRef(now());
  /** The thinking time of the player's last move (saved with a paused game whose move was still being checked). */
  const lastThought = useRef(restored?.thinkMs ?? 0);
  useEffect(() => {
    if (myTurn) thinkStart.current = now();
  }, [myTurn, fen]);
  // the coach looks at the position while the player thinks: after the move the check takes half as long
  useEffect(() => {
    if (withCoach && myTurn) void coachApi.prepareMove(fen, settings?.playCheck ?? 'standard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withCoach, myTurn, fen]);

  // ----- the coach beside the game (no key: coach/brain) -----
  const style: Style = isStyle(settings.coachStyle) ? settings.coachStyle : 'straight';
  // chosen in the menu or by words, it holds from the next sentence on
  const voice = useRef(style);
  voice.current = style;
  const setStyle = (s: Style) => {
    voice.current = s;
    void saveSettings({ coachStyle: s });
  };
  const netRef = useRef<NetMemory>(restored?.net?.mem ?? freshNet());
  /** The answer drawn after a second slip in the same position (shown while that position is on the board). */
  const [netAnswer, setNetAnswer] = useState<NetCard | null>(restored?.net?.answer ?? null);
  const [netBadge, setNetBadge] = useState<{ square: string; special: 'great' | 'brilliant'; fen: string } | null>(null);
  const [netStops, setNetStops] = useState<StopRecord[]>(restored?.net?.stops ?? []);
  /** Their move just before the player's last one: the coach's question may go back to it. */
  function moveBefore(): LessonMoment['prev'] {
    const h = chess.current.history({ verbose: true });
    const m = h[h.length - 2];
    return m ? { fen: m.before, uci: m.from + m.to + (m.promotion ?? ''), san: m.san } : undefined;
  }
  const counts = useRef<SpotCounts | null>(null);
  /** What the coach says at a stop. How often this happens to him is counted once, at the first stop. */
  const stopWords = (): LessonWords => ({
    talk: talker(voice.current, saidMemory), story: 'blow', good: null,
    habit: (m) => habitFacts(m, netStops.filter((x) => x.spot === m.spot && x.fenBefore !== m.fenBefore).length, counts.current ??= spotCounts(savedGames, savedAnalyses)),
  });
  // his tries are looked at by the bot's engine: the bot waits while the game is stopped
  const stopLook = useMemo<Look>(() => cachedLook((f, o) => (pool.current ? pool.current.analyse(f, o) : Promise.reject(new Error('The game is over.')))), []);
  // one talk over the whole game. Opened again while it was stopped: the stopped move is on the page as it was, as a moment
  // of a lesson (the question, his tries on the board, the reason); a stop from before that he cannot explain says so
  const coach = useGameCoach(playerColor, () => {
    const card = restored?.net?.stop;
    const m = card && momentInPlay(card.facts, practiceId.current, moveBefore());
    if (m) return { m };
    if (card) return { line: 'Stop. This gives away a lot. Look for a better move.' };
    if (restored) return { line: restored.net?.answer ? answerText(restored.net.answer.facts) : '' };
    return { line: withCoach ? talker(style, saidMemory).watching() : '' };
  }, stopLook, stopWords);
  const coachSays = (text: string, tone?: 'good') => coach.act({ type: 'reply', text, ...(tone ? { tone } : {}) });

  /** The game as the app's server wants it for the engine's facts about a move. */
  const playContext = useCallback((): PlayContext => ({
    startFen,
    moves: chess.current.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')),
    playerColor, level,
  }), [startFen, playerColor, level]);

  function undoPlies(n: number) {
    botToken.current++;
    const c = chess.current;
    let done = 0;
    for (let i = 0; i < n && c.history().length > 0; i++) {
      c.undo();
      done++;
    }
    if (!done) return;
    plyLog.current = plyLog.current.slice(0, c.history().length);
    setMoves((m) => m.slice(0, Math.max(0, m.length - done)));
    setFen(c.fen());
  }

  /**
   * Normal game: take back the player's last move (and the bot's answer, if it came). A bot still thinking is stopped first.
   * Both clocks go back to what they showed before the player's move. The game then does not count in the player's progress.
   */
  function takeBackNormal() {
    if (endingRef.current) return;
    const t = takeBackOf(plyLog.current, playerColor);
    if (!t) return;
    stopBotSearch();
    undoPlies(t.undo);
    const k = clocks.current;
    k.white = t.clocks.white;
    k.black = t.clocks.black;
    k.running = playerColor;
    k.since = now();
    setTakebacks((n) => n + 1);
  }

  /**
   * After each of the player's moves in a game with the coach: the engine's facts (free, no key), then the coach decides
   * whether he speaks. The player's move is on the board; the bot waits until this is done.
   */
  async function judgeSafety(ms: number) {
    const ctx = playContext();
    setNetChecking(true);
    try {
      const f = await coachApi.moveFacts(ctx, undefined, settings?.playCheck ?? 'standard');
      if (chess.current.history().length !== ctx.moves.length || endingRef.current) return;
      const m = momentInPlay(f, practiceId.current, moveBefore());
      const { decision, mem: next } = netAfterMove(netRef.current, f, m);
      netRef.current = next;
      const talk = talker(style, saidMemory);
      const records = attemptsFor(practiceId.current, decision, f, ms, Date.now());
      if (records.length) saveCheckAttempts(records).catch(() => {});
      if (decision.kind === 'stop') {
        setNetStop({ question: decision.question, facts: f });
        if (m) coach.halt(m);
        else coach.resume('Stop. This gives away a lot. Look for a better move.');
        setNetStops((s) => [...s, { fenBefore: f.fenBefore, question: decision.question, fixed: false, ...(m?.spot ? { spot: m.spot } : {}) }]);
      } else if (decision.kind === 'answer') {
        // The same position again: take this try back too, and draw the answer.
        undoPlies(1);
        setNetAnswer({ question: decision.question, facts: f });
        setNetStops((s) => shownNow(s, f.fenBefore));
        coachSays(`${talk.second()} ${answerText(f)}`);
      } else if (decision.kind === 'fixed') {
        setNetStops((s) => holdsNow(s, f.fenBefore));
        if (f.special) setNetBadge({ square: f.uci.slice(2, 4), special: f.special, fen: f.fenAfter });
        coachSays(f.special ? talk.praise(f.special) : talk.holds(), 'good');
      } else if (decision.kind === 'special' && f.special) {
        setNetBadge({ square: f.uci.slice(2, 4), special: f.special, fen: f.fenAfter });
        coachSays(talk.praise(f.special), 'good');
      }
    } catch {
      coachSays('I couldn\'t check that move, the engine didn\'t answer. The game goes on.');
    } finally {
      setNetChecking(false);
    }
  }

  /** The game is stopped: "Take it back". The next slip in this position shows the answer. */
  function netTakeBack() {
    if (!netStop) return;
    if (moveTold(coach.now.current)) setNetStops((s) => shownNow(s, netStop.facts.fenBefore));
    undoPlies(1);
    setNetStop(null);
    coach.resume();
  }

  /** The game is stopped: "Keep my move". The bot answers and the game goes on. */
  function netKeep() {
    setNetStop(null);
    netRef.current = { retry: null };
    coach.resume(talker(style, saidMemory).kept());
  }

  /** With the coach, on his turn or the bot's: his last move goes back, and the bot's answer if it came. */
  function netUndo() {
    if (endingRef.current || netChecking || netStop) return;
    const t = takeBackOf(plyLog.current, playerColor);
    if (!t) return;
    stopBotSearch();
    undoPlies(t.undo);
    netRef.current = freshNet();
    setNetAnswer(null);
    coach.resume();
    setNetBadge(null);
  }

  // ----- the three looks: the Safe? pause (the red ring) -----
  /** The bot's clock stands still while the "Before the bot answers" card is open (it is not the bot's fault that it waits). */
  // (a paused game opened with that card open starts with the bot's clock stopped)
  // (with the colours off now no card waits: the bot's clock is not held, see runningOnOpen)
  const botClockPaused = useRef(!!restored?.looksStop && useLooks.getState().on);
  function pauseBotClock() {
    const k = clocks.current;
    if (noClock) return;
    if (awayRef.current) {
      // away: no clock runs now; the bot's must not start when the game is back
      if (frozenSide.current !== botColor) return;
      frozenSide.current = null;
      botClockPaused.current = true;
      return;
    }
    if (k.running !== botColor) return;
    k[botColor] = Math.max(0, k[botColor] - (now() - k.since));
    k.running = null;
    botClockPaused.current = true;
  }
  function resumeBotClock() {
    if (!botClockPaused.current) return;
    botClockPaused.current = false;
    const k = clocks.current;
    if (endingRef.current) return;
    if (awayRef.current) {
      // away: the bot's clock starts when the game is back
      if (frozenSide.current === null) frozenSide.current = botColor;
      return;
    }
    if (k.running !== null) return;
    k.running = botColor;
    k.since = now();
  }
  useEffect(() => {
    if (!looksHold) resumeBotClock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looksHold]);

  /** After the player's move in a normal game with the colours on: does it leave a red ring that the engine agrees with? */
  async function judgeLooks() {
    const h = chess.current.history({ verbose: true });
    const m = h[h.length - 1];
    if (!m) return;
    const uci = m.from + m.to + (m.promotion ?? '');
    const marks = looksAfterMove(m.before, uci, playerColor).filter((x) => x.tone === 'ring');
    if (!marks.length) return;
    pauseBotClock();
    setLooksChecking(true);
    let stopped = false;
    try {
      const [r] = await verifyMoves([{ fenBefore: m.before, uci }]);
      if (r === 'ok' && !endingRef.current && chess.current.fen() === m.after && useLooks.getState().on) {
        setLooksStop({ fen: m.after, marks });
        stopped = true;
      }
    } finally {
      setLooksChecking(false);
      if (!stopped) resumeBotClock();
    }
  }

  /** "Before the bot answers" card: "Take it back" (the normal take-back: the player's move goes, both clocks go back). */
  function looksTakeBack() {
    setLooksStop(null);
    botClockPaused.current = false;
    takeBackNormal();
  }

  /** "Before the bot answers" card: "Play it anyway". The bot answers. */
  function looksPlayOn() {
    setLooksStop(null);
  }

  function onBoardMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') {
    if (turn !== playerColor) return playSound('error');
    if (netHold) return playSound('error');
    const thought = now() - thinkStart.current;
    if (!applyMove(from, to, promotion)) return playSound('error');
    lastThought.current = thought;
    if (withCoach) {
      setNetAnswer(null);
      // a new move, an empty page; only an answer he still waits for keeps it
      if (!game.talk.busy) coach.resume();
      setNetBadge(null);
      if (!endingRef.current) void judgeSafety(thought);
    }
    if (looksOn && !withCoach && !endingRef.current) void judgeLooks();
  }

  function resign() {
    setConfirmResign(false);
    // by words he can resign at a stop too: then nothing is stopped any more
    if (netStop) {
      setNetStop(null);
      coach.resume();
    }
    finish({ result: 'loss', termination: 'resignation', pgnResult: pgnWin(botColor), text: RESIGNED_TEXT }, true);
  }

  // ----- the end: the game is saved in My games, and the engine reviews it at once (never the coach) -----
  const [savedRec, setSavedRec] = useState<GameRecord | null>(null);
  const savedRef = useRef<GameRecord | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // the page was left while the engine was checking the finished game: the review goes on in the background
      const ctrl = abort.current;
      if (ctrl && !ctrl.signal.aborted) {
        ctrl.abort();
        if (savedRef.current) reviewSoon([savedRef.current.id]);
      }
    };
  }, []);

  const playerName = settings.username.trim() || 'You';
  const botName = botNameOf(level);
  /** The paused copy of this game is no longer needed (the game is over). */
  const dropPaused = () => {
    if (useApp.getState().paused.some((p) => p.id === gameId.current)) removePaused(gameId.current, 'over').catch(() => {});
  };

  /** The engine checks the saved game here, with the engine settings, as the review page does. `asked`: a button, not by itself. */
  async function startReview(rec: GameRecord, asked: boolean) {
    if (!asked && !useApp.getState().settings.analyseOnThisDevice) return;
    if (!alive.current) {
      if (!asked) reviewSoon([rec.id]);
      return;
    }
    setReviewError(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setProgress({ done: 0, total: rec.plyCount + 1 });
    try {
      const a = await analyseOneGame(rec, { signal: ctrl.signal, onProgress: (done, total) => setProgress({ done, total }) });
      await saveAnalysis(a);
      setReviewed(true);
    } catch (e) {
      if (!ctrl.signal.aborted) setReviewError(`The game is saved, but the engine could not check it. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      if (abort.current === ctrl) abort.current = null;
      setProgress(null);
    }
  }

  /** Saves the finished game in My games (always: there is no "do not save"), then the engine reviews it. */
  async function saveFinished(e: Ending) {
    setSaveError(null);
    const rec = savedRef.current ?? gameRecordOf({ setup, moves, takebacks, looksUsed }, e, playerName);
    try {
      if (!savedRef.current) {
        await addGames([rec]);
        savedRef.current = rec;
        setSavedRec(rec);
      }
    } catch (err) {
      setSaveError(`The game could not be saved. ${err instanceof Error ? err.message : ''}`.trim());
      return;
    }
    dropPaused();
    await startReview(rec, false);
  }

  const endHandled = useRef(false);
  useEffect(() => {
    if (!ending || endHandled.current) return;
    endHandled.current = true;
    if (moves.length) void saveFinished(ending);
    else dropPaused();
    // the game ended: what was played then is what is saved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ending]);

  /** Once the engine has checked the finished game: is there something for the coach to go through with him? */
  const lessonWaits = useMemo(() => {
    const a = savedRec && reviewed ? savedAnalyses[savedRec.id] : undefined;
    return !!savedRec && !!a && lessonMoments(savedRec, a).length > 0;
  }, [savedRec, reviewed, savedAnalyses]);

  // ----- layout: the shared board frame (ui/frame), as on the game review -----
  // the board starts from the player's side; Flip (or the F key, as on the review) turns it
  const [orientation, setOrientation] = useState<Color>(playerColor);
  const flip = () => setOrientation((o) => other(o));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setOrientation((o) => other(o));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const savedMark = useApp((s) => s.bookmarks.find((b) => samePosition(b.fen, fen)));
  const saveBookmark = useApp((s) => s.saveBookmark);
  const removeBookmark = useApp((s) => s.removeBookmark);
  const setLooksOn = useLooks((s) => s.set);
  const last = moves[moves.length - 1];
  const lastMove: [string, string] | undefined = last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined;
  const movable = myTurn && !netHold ? playerColor : 'none';
  // the talk with the coach over the whole game: what his words do, what the coach shows, what is read aloud
  const book = useBook();
  const opening = useMemo(() => (withCoach && book ? followBook(book, moves.map((m) => m.fen)).at(-1)?.name : undefined), [withCoach, book, moves]);
  const canGoBack = !ending && !netChecking && (!!netStop || !!takeBackOf(plyLog.current, playerColor));
  const game = useGameTalk({
    coach, on: withCoach && !ending, me: playerColor, words: stopWords, look: stopLook, setStyle, aloud: !!settings.coachAloud,
    fen, last: lastMove, play: playContext, facts: opening ? { opening } : {},
    takeBack: canGoBack ? (netStop ? netTakeBack : netUndo) : null, keep: netStop ? netKeep : null, resign: () => setConfirmResign(true),
    move: (uci) => { const m = splitUci(uci); onBoardMove(m.from, m.to, m.promotion as Parameters<typeof onBoardMove>[2]); },
  });
  const tc = noClock ? null : `${Math.round((base / 60) * 10) / 10} + ${inc}`;

  // "Board vision" switch: what the move just played changed, drawn on the board in the colours of the questions
  const visionOn = useVisionOverlay((s) => s.on);
  const setVisionOn = useVisionOverlay((s) => s.set);
  const visionPic = useMemo(() => {
    if (!visionOn || looksOn) return null;
    const h = chess.current.history({ verbose: true });
    const m = h[h.length - 1];
    return m ? pictureOf(m.before, m.from + m.to + (m.promotion ?? '')) : null;
    // the position on the board is all that matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visionOn, looksOn, fen]);
  // look 2 is drawn only once the engine has checked this move and agrees
  const [visionChecked, setVisionChecked] = useState<{ fen: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!visionPic) return;
    let stop = false;
    void verifyMoves([{ fenBefore: visionPic.fenBefore, uci: visionPic.uci }]).then(([r]) => {
      if (!stop) setVisionChecked({ fen: visionPic.fenAfter, ok: r === 'ok' });
    });
    return () => {
      stop = true;
    };
  }, [visionPic]);
  const visionDangerOk = !!visionPic && visionChecked?.fen === visionPic.fenAfter && visionChecked.ok;

  // "Three looks" switch, on the player's turn: red and blue after the bot's move (or on the starting position), drawn only
  // once the engine has checked that move and agrees with the simple rule. Nothing is drawn while it is asked.
  const looksTurn = useMemo(() => {
    if (!looksOn || ending || turn !== playerColor) return null;
    const h = chess.current.history({ verbose: true });
    const m = h[h.length - 1];
    if (!m) return { key: fen, check: null, marks: looksOnPosition(fen, playerColor) };
    const uci = m.from + m.to + (m.promotion ?? '');
    return { key: `${m.before} ${uci}`, check: { fenBefore: m.before, uci }, marks: looksAfterMove(m.before, uci, playerColor) };
    // the position on the board is all that matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looksOn, ending, fen, turn, playerColor]);
  const [looksVerdict, setLooksVerdict] = useState<{ key: string; ok: boolean } | null>(null);
  useEffect(() => {
    const check = looksTurn?.check;
    if (!looksTurn || !check) return;
    let stop = false;
    const key = looksTurn.key;
    void verifyMoves([check]).then(([r]) => {
      if (!stop) setLooksVerdict({ key, ok: r === 'ok' });
    });
    return () => {
      stop = true;
    };
  }, [looksTurn]);
  /** null while the engine is asked */
  const looksAgreed = !looksTurn ? null : !looksTurn.check ? true : looksVerdict?.key === looksTurn.key ? looksVerdict.ok : null;
  const looksMarks = looksStopNow ? looksStopNow.marks : looksTurn && looksAgreed ? looksTurn.marks : null;
  const looksDrawn = looksMarks ? looksShapes(looksMarks) : null;
  // a game in which the colours were on at any moment is saved as a helped game
  const [looksUsed, setLooksUsed] = useState(() => !!restored?.looksUsed || useLooks.getState().on);
  useEffect(() => {
    if (looksOn && !ending) setLooksUsed(true);
  }, [looksOn, ending]);

  // ----- the game saved after every move (it shows as "Paused" in My games when it is left) -----
  const checkPending = netChecking || looksChecking;
  snapshot.current = () => {
    if (!owned.current || endingRef.current || !moves.length) return null;
    return pausedGameOf({
      id: gameId.current,
      startedAt: startedAt.current,
      setup,
      moves,
      plyLog: plyLog.current,
      clocks: clocksAt(clocks.current, now()),
      takebacks,
      looksUsed,
      practiceId: practiceId.current,
      ...(withCoach ? { net: { mem: netRef.current, stops: netStops, stop: netStop, answer: netAnswer } } : {}),
      looksStop: looksStopNow,
      checkPending,
      thinkMs: lastThought.current,
    }, Date.now());
  };
  useEffect(() => {
    // taken back to the very start: the same as a new game, so no paused copy is kept (review G3)
    if (!moves.length && owned.current && !endingRef.current) void unsavePaused(gameId.current).catch(() => {});
    persist(false);
  }, [persist, unsavePaused, moves, takebacks, looksUsed, netStops, netStop, netAnswer, looksStopNow, checkPending]);

  // A paused game left while the player's last move was being checked: that check runs again now (the bot waits).
  const rechecked = useRef(false);
  useEffect(() => {
    if (!pending || rechecked.current) return;
    rechecked.current = true;
    const botToMove = turnOf(chess.current.fen()) === botColor;
    if (!endingRef.current && botToMove && withCoach) void judgeSafety(lastThought.current);
    else if (!endingRef.current && botToMove && useLooks.getState().on) void judgeLooks().finally(() => setLooksChecking(false));
    else {
      setNetChecking(false);
      setLooksChecking(false);
    }
    // once, when the game opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The coach's answer after a second slip: green arrow = the better move, red arrow = the reply that punishes the player's move.
  const answerOn = !!netAnswer && fen === netAnswer.facts.fenBefore;
  const answerShapes: BoardShape[] = [];
  if (answerOn && netAnswer) {
    const f = netAnswer.facts;
    if (f.bestUci) answerShapes.push({ orig: f.bestUci.slice(0, 2), dest: f.bestUci.slice(2, 4), brush: 'green' });
    const p = punishOf(f);
    if (p) answerShapes.push({ orig: p.uci.slice(0, 2), dest: p.uci.slice(2, 4), brush: 'red' });
  }
  const visionLooks = visionDangerOk ? LOOK_ORDER : LOOK_ORDER.filter((l) => l !== 'danger');
  const vision = visionPic ? changeShapes(visionPic, playerColor, visionLooks) : null;
  const visionLegend = visionPic ? changeLegend(visionPic, playerColor, visionLooks) : [];
  const boardShapes = [...(answerOn ? answerShapes : [...(vision?.shapes ?? []), ...(looksDrawn ? looksDrawn.shapes : [])]), ...game.shapes];
  // the dashed red rings (Safe?) of Board vision and of the colours, and Board vision's "!" signs; none on the answer
  const boardRings = answerOn ? [] : [...(vision?.rings ?? []), ...(looksDrawn?.rings ?? [])];
  const boardSigns = answerOn ? [] : vision?.badges ?? [];
  // "Show best move" and "Show threat" (ui/hints): only once the game is over, never while it is played. The final position
  // is a free board: the engine looks at it. B and T switch them.
  const boardHints = useHintArrows({ fen, enabled: !!ending });
  // "Why?" (src/why), only once the game is over: the last move on the board; each line shows its own board
  const whyState = useWhy(ending ? inputFromMoves(startFen, moves, playerColor) : null);
  const whyView = ending ? whyState.view : null;
  const whyOther = !!whyView && whyView.fen !== fen;
  useHintKeys(!!ending);
  const boardBadge = netBadge && netBadge.fen === fen ? badgeFor(netBadge.square, undefined, netBadge.special) : null;

  // After every bot move, "Threat?" lights up for a moment. A stop lights the question that would have caught the slip;
  // a stop about a move that was not safe marks the shield (Safe?) of every row and lights none: Safe? is part of every step.
  const cue: CheckKind | null = myTurn && moves.length > 0 && last && turnOf(last.fen) === playerColor ? 'their_move' : null;
  const stopQuestion = netStop ? netStop.question : answerOn && netAnswer ? netAnswer.question : null;
  const stopUnsafe = isUnsafeCheck(stopQuestion);
  const stopLine = stopUnsafe ? null : lineOfCheck(stopQuestion);
  const frameworkProps = {
    cue: lineOfCheck(cue), cueKey: moves.length, lit: stopLine ? { line: stopLine, words: [] } : null, shields: stopUnsafe, tone: 'stop' as const,
  };

  // the game is stopped: the board shows the coach's question (he plays their move there), then the steps of the reason
  const stop = netStop ? coach.stop : null;
  const stopView = stop && game.view;

  // The bars above and below the board: the frame's player bars. The clock is drawn here, with PlayerBar's own look,
  // because the clock of the side to move turns red in its last 20 seconds, which PlayerBar has no way to show.
  const material = materialOf(stopView?.fen ?? whyView?.fen ?? fen);
  const playerBar = (c: Color) => {
    const isBot = c === botColor;
    const ms = left(c);
    const active = !ending && turn === c;
    const low = !noClock && ms < 20_000;
    return (
      <PlayerBar
        color={c}
        name={isBot ? botName : playerName}
        you={!isBot}
        material={material[c]}
        tag={(
          <>
            {stopView && c !== orientation && <span className="shrink-0 rounded-full border border-accent px-2 py-0.5 text-xs font-semibold text-accent" data-stop-tag>{stopView.tag}</span>}
            {isBot && active && !hold && <Loader2 size={14} className="shrink-0 animate-spin text-muted" aria-label="The bot is thinking" />}
            {!noClock && (
              <span
                data-clock={isBot ? 'bot' : 'you'}
                title="Time left on the clock"
                aria-label={`${isBot ? 'Bot' : 'Your'} clock`}
                className={cx(
                  'ml-auto shrink-0 rounded-md px-2.5 py-0.5 font-mono text-sm tabular',
                  active ? (low ? 'bg-bad text-bg' : 'bg-ink text-bg') : 'bg-raised text-muted',
                )}
              >
                {formatClock(ms)}
              </span>
            )}
          </>
        )}
      />
    );
  };

  // ----- the pieces of the screen -----
  const moveNo = Number(fen.split(' ')[5]) || 1;
  const bookmarkLabel = `${withCoach ? 'Game with the coach' : KIND_NAME.normal} against the bot (level ${level}), move ${moveNo}, ${turn === 'white' ? 'White' : 'Black'} to move`;
  const canTakeBackNormal = !ending && !!takeBackOf(plyLog.current, playerColor);
  const takeBackNote = takeBackLine(takebacks);

  // the Save tool: this position in Bookmarks; pressed again, it comes out
  function toggleBookmark() {
    if (savedMark) return void removeBookmark(savedMark.id);
    const t = Date.now();
    void saveBookmark({
      id: `bm-${t}-${Math.floor(Math.random() * 1e6)}`, fen, createdAt: t, label: bookmarkLabel, source: 'play', orientation: playerColor,
      ...(savedRec ? { gameId: savedRec.id, ply: last?.ply ?? firstPly - 1 } : {}),
    });
  }

  // the back arrow: to the setup. A game going on is not lost: it is paused, and waits in My games.
  const backTitle = !ending && moves.length > 0 ? 'Pause this game and go back. It waits in My games.' : 'Change the setup';

  // The rail on the left: the board tools (the square names and the pen come with BoardTools), then this game's own
  // switches; once the game is over, the hint switches (B, T) and "Why?".
  const boardTools = (
    <BoardTools rail>
      <RailButton
        icon={savedMark ? <BookmarkCheck size={17} /> : <BookmarkIcon size={17} />} name="Save" on={!!savedMark} onClick={toggleBookmark}
        title={savedMark ? 'Saved in Bookmarks. Press to remove it.' : 'Save this position to look at later'}
      />
      <RailButton icon={<Repeat2 size={17} />} name="Flip" keyHint="F" title="Flip the board (F)" onClick={flip} />
      <RailLine />
      {ending && <HintToggles size="sm" rail waiting={boardHints.waiting} problem={boardHints.problem} />}
      {ending && <WhyButton why={whyState} rail />}
      {ending && <RailLine />}
      <RailButton icon={<Eye size={17} />} name="Vision" on={visionOn} title={VISION_TITLE} onClick={() => setVisionOn(!visionOn)} />
      <RailButton icon={<LooksDots />} name="Colours" on={looksOn} title={LOOKS_TITLE} onClick={() => setLooksOn(!looksOn)} />
      <FullScreenTile />
    </BoardTools>
  );

  const atStop = stopView ? {
    fen: stopView.fen, lastMove: stopView.last, movable: stopView.movable, shapes: [...stopView.shapes, ...game.shapes], highlights: stopView.highlights,
    onMove: (from: string, to: string, promotion?: string) => coach.answer(from + to + (promotion ?? '')),
    // an arrow is an answer too
    ...(stopView.movable !== 'none' ? { onArrow: (from: string, to: string) => { const uci = arrowMove(stopView.fen, from, to); if (uci) coach.answer(uci); } } : {}),
  } : null;
  useSessionKeys((k) => {
    if (!stop) return false;
    const key = k.toLowerCase();
    const { stage, busy, demo } = coach.lesson;
    if (k === 'Enter') { netTakeBack(); return true; }
    if (stage !== 'find' || busy || demo) return false;
    if (key === 'h' && stop.moment.ask !== 'move') { coach.act({ type: 'hint' }); return true; }
    if (key === 'a') { coach.showMe(); return true; }
    return false;
  });

  const theBoard = atStop ? <Board {...atStop} orientation={orientation} /> : (
    <Board
      fen={whyView?.fen ?? fen} orientation={orientation} lastMove={whyView && whyView.fen !== fen ? undefined : lastMove}
      movable={whyView && whyView.fen !== fen ? 'none' : movable} onMove={onBoardMove}
      shapes={whyView ? whyState.shapes : withHints(boardShapes, boardHints.shapes)} badge={whyOther ? null : boardBadge} rings={whyOther ? [] : boardRings} signs={whyOther ? [] : boardSigns}
      {...(looksDrawn && !answerOn && !whyOther ? { highlights: looksDrawn.highlights } : {})}
    />
  );

  // where the game stands, and the cards that stop the game (their own buttons answer them)
  const status = ending ? null : withCoach ? (
    stop ? <CoachStop key={netStops.length} coach={coach} stop={stop} game={game} />
      : <CoachStatus myTurn={myTurn} checking={netChecking} stopped={!!netStop} game={game} botError={botError} />
  ) : (
    <div className={PANEL_PART} data-status>
      <p className="text-sm">
        {turn === playerColor ? <b>Your move.</b> : looksHold ? <span className="text-muted">The bot waits.</span> : <span className="text-muted">The bot is thinking…</span>}
      </p>
      {botError && <p className="mt-1 text-sm text-bad">The bot had a problem: {botError}</p>}
      {takeBackNote && <p className="mt-1 text-xs text-muted">{takeBackNote}</p>}
      {looksUsed && <p className="mt-1 text-xs text-warn">Colours on: does not count</p>}
    </div>
  );

  // what the board shows about the last move: Board vision's legend, the colours' sentences, and "Why?" after the game
  const moveNotes = (
    <>
      {(visionLegend.length > 0 || (looksTurn && looksAgreed !== null)) && (
        <div className={cx(PANEL_PART, 'space-y-2')} data-move-notes>
          {visionLegend.length > 0 && <ChangeLegend items={visionLegend} />}
          {looksTurn && looksAgreed !== null && <LooksNotes marks={looksTurn.marks} agreed={looksAgreed} />}
        </div>
      )}
      {ending && whyState.open && <div className={WHY_PART}><WhyLines why={whyState} /></div>}
    </>
  );

  // "Before every move": a part of the panel in a wide window, the strip of boxes in a narrow one
  const questions = !ending ? (
    <div className="px-3 py-2" data-questions>
      <FrameworkSide {...frameworkProps} />
      <FrameworkUnder {...frameworkProps} />
    </div>
  ) : null;

  // After the game: it is saved in My games at once and the engine checks it (the review). Leaving before the engine is
  // done is fine: the review goes on in the background.
  const autoReview = settings.analyseOnThisDevice;
  const endSection = ending ? (
    <>
      <div className={cx(PANEL_PART, 'cc-fade-in')} data-result>
        <p className="text-lg font-semibold">
          {ending.result === 'win' ? 'You won' : ending.result === 'loss' ? 'You lost' : 'Draw'}
        </p>
        <p className="mt-1 text-sm text-muted">{ending.text}</p>
        {takeBackNote && <p className="mt-1 text-xs text-muted">{takeBackNote}</p>}
        {moves.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No moves were played, so there is nothing to save.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {savedRec && <p className="text-sm text-good" data-saved>Saved in My games.</p>}
            {!savedRec && !saveError && <p className="text-sm text-muted">Saving the game…</p>}
            {progress && (
              <ProgressBar
                value={progress.done}
                max={progress.total}
                label={<><span>The engine is checking your game…</span><span className="tabular">{progress.done} / {progress.total}</span></>}
              />
            )}
            {savedRec && lessonWaits && (
              <Button variant="primary" icon={GraduationCap} onClick={() => navigate(lessonLink(savedRec.id))}>Go through it with the coach</Button>
            )}
            {savedRec && (
              <Button variant={lessonWaits ? 'secondary' : 'primary'} icon={Search} onClick={() => navigate(`/games/${savedRec.id}`)}>Open the review</Button>
            )}
            {savedRec && !reviewed && !progress && !autoReview && !reviewError && (
              <Button icon={Search} onClick={() => void startReview(savedRec, true)}>Check it with the engine</Button>
            )}
            {saveError && <p className="text-sm text-bad">{saveError}</p>}
            {saveError && <Button icon={RotateCcw} onClick={() => void saveFinished(ending)}>Try again</Button>}
            {reviewError && <p className="text-sm text-bad">{reviewError}</p>}
            {savedRec && reviewError && !progress && (
              <Button icon={RotateCcw} onClick={() => void startReview(savedRec, true)}>Try again</Button>
            )}
          </div>
        )}
      </div>
      {withCoach && moves.length > 0 && <CoachSummary stops={netStops} />}
    </>
  ) : null;

  // the bottom bar: the game's main buttons; after it, a new game. A card that stops the game has its own buttons.
  const barButtons = ending ? (
    <>
      <BarButton icon={RotateCcw} onClick={onAgain}>Play again</BarButton>
      <BarButton icon={SlidersHorizontal} onClick={onSetup}>Change the setup</BarButton>
    </>
  ) : withCoach ? (netStop ? (
    <>
      <button type="button" className={PANEL_GOLD} onClick={netTakeBack} title="Enter" data-gold><Undo2 size={16} aria-hidden /> Take it back</button>
      <BarButton icon={Play} onClick={netKeep}>Keep my move</BarButton>
    </>
  ) : (
    <>
      <BarButton icon={Undo2} disabled={netChecking || !canTakeBackNormal} onClick={netUndo}>Take back</BarButton>
      <BarButton tone="danger" icon={Flag} onClick={() => setConfirmResign(true)}>Resign</BarButton>
    </>
  )) : (
    <>
      <BarButton icon={Undo2} disabled={!canTakeBackNormal} onClick={takeBackNormal}>Take back</BarButton>
      <BarButton tone="danger" icon={Flag} onClick={() => setConfirmResign(true)}>Resign</BarButton>
    </>
  );

  // ----- the right panel, the same as on every board page (ui/frame/SidePanel.tsx) -----
  const panel = (
    <SidePanel
      back={{ press: onSetup, label: backTitle }}
      title={KIND_NAME[withCoach ? 'safety' : 'normal']}
      right={(
        <>
          {tc && <Badge>{tc}</Badge>}
          {withCoach && !ending && <TalkMenu style={style} onStyle={setStyle} talk={game.talk} />}
        </>
      )}
      moves={<MovesPart moves={moves.map((m) => ({ ply: m.ply, san: m.san }))} current={last?.ply ?? 0} onSelect={() => {}} />}
      controls={barButtons}
      foot={withCoach && !ending && <CoachBox game={game} stopped={!!stop} onEmpty={netStop ? netTakeBack : undefined} />}
    >
      <div data-play-body>
        {saveTrouble && !ending && (
          <p className={cx(PANEL_PART, 'text-sm text-warn')} data-save-trouble>
            This game could not be saved just now. Keep this page open: it tries again after the next move.
          </p>
        )}
        {status}
        {looksStopNow && !ending && (
          <div className="p-2"><LooksStopCard marks={looksStopNow.marks} onTakeBack={looksTakeBack} onPlayOn={looksPlayOn} /></div>
        )}
        {endSection}
        {moveNotes}
        {questions}
      </div>
    </SidePanel>
  );

  // The shared board frame (ui/frame), as on the game review: the board is the same size and in the same place, and
  // the frame fills the window in full screen too. Play shows no score bar while a game is played: the slot stays.
  return (
    <>
      <BoardFrame
        rail={boardTools}
        top={playerBar(other(orientation))}
        bottom={playerBar(orientation)}
        board={theBoard}
        side={panel}
      />
      <ResignBox open={confirmResign} fen={fen} color={playerColor} onClose={() => setConfirmResign(false)} onResign={resign} />
    </>
  );
}

// ---------------- the panel's parts ----------------

/** A button of the panel's bottom bar, with its name on it. `danger`: the one that ends the game. */
function BarButton({ icon: Icon, tone, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; tone?: 'danger' }) {
  return (
    <button type="button" {...rest} className={cx(PANEL_BAR, tone === 'danger' && 'text-bad!')}>
      <Icon size={15} className="shrink-0" aria-hidden />
      {children}
    </button>
  );
}

/** The colours switch's icon in the rail: a dot for each of its marks (red, blue, the red ring), as on the old switch. */
function LooksDots() {
  return (
    <span className="inline-flex gap-0.5">
      {LOOK_LINES.map((l) => (
        <span
          key={l.tone}
          className={cx('h-2.5 w-2.5 rounded-full', l.ring && 'border-2')}
          style={l.ring ? { borderColor: LOOK_DOT[l.tone] } : { background: LOOK_DOT[l.tone] }}
        />
      ))}
    </span>
  );
}
