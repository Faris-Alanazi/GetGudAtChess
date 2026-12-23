// A talk with the coach, wherever it is: about his chess (his own page, Progress), about a game, about the position on the
// analysis board. The questions the app can answer by itself it answers at once and for free, with words that were worked out
// from his games (`ready`); everything else goes to the coach's AI on the app's own server, when there is a key. Every
// sentence can carry a drawing, shown while it is said.
import type { PieceSymbol } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProfileSpeed } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { coachApi } from '../api';
import { isStyle, noMemory, talker } from '../brain/talk';
import { useAloud } from '../lesson/aloud';
import { sanToWords, type BoardStateMsg, type CoachAction, type CoachEvent } from '../protocol';
import { hasEars, useCoachStatus, useMind } from '../status';
import { answerOf, tellsAnswer } from './answer';
import {
  drawingFor, fromToday, isOver, keepTalk, keptTalk, linesOf, newTalkId, sanIn, unheard, type ChatLine, type CoachQuestion, type Drawing,
} from './chat';
import { NO_KEY, readyFor, type ReadyAnswer } from './ready';
import { useMic, type Mic } from './useMic';

export interface ChatSetup {
  mode: 'talk' | 'review' | 'position';
  /** The name it is kept under between two visits. Pages with the same name go on with the same talk. */
  keep: string;
  /** Starts afresh every day. */
  daily?: boolean;
  gameId?: string;
  /** The board of the page. None: there is no board, and a position is shown under the words. */
  board?: BoardStateMsg;
  onAction?: (a: CoachAction) => void;
  onGoTo?: (ply: number | undefined, fen: string | undefined) => void;
  /** One of the coach's questions is open: the page hides what would give the answer away. */
  onQuestion?: (open: boolean) => void;
  /** The questions the app answers by itself. */
  ready?: readonly ReadyAnswer[];
}

export interface CoachChat {
  /** The talk it is now; another one after "New talk". */
  id: string;
  lines: ChatLine[];
  /** He understands free words. Undefined while that is still read. */
  mind: boolean | undefined;
  working: boolean;
  /** Something went wrong; `again`: say the same once more. */
  problem: { text: string; again?: () => void } | null;
  question: CoachQuestion | null;
  /** The line that is being said now. */
  saying: string | null;
  say: (text: string) => void;
  /** One of the questions the app answers by itself. */
  ask: (r: ReadyAnswer) => void;
  /** "Tell me more" after the explanation of his evaluation. */
  more: (words: string, speed: ProfileSpeed) => void;
  asked: ReadonlySet<string>;
  /** "Yes" or "no" to a question of the coach. */
  answerSafe: (yes: boolean) => void;
  giveUp: () => void;
  /** He moved a piece while a question is open. True: it was his answer, and the board does not play it. */
  ownerMove: (fenBefore: string, uci: string) => boolean;
  pick: (l: ChatLine) => void;
  speak: boolean;
  canSpeak: boolean;
  setSpeak: (on: boolean) => void;
  mic: Mic | null;
  /** "New talk". */
  fresh: () => void;
}

/** What was said stays while the app is open, also what the server never heard (the ready answers). */
const memory = new Map<string, { id: string; day: string; lines: ChatLine[] }>();
const today = () => new Date().toDateString();
/** The browser's own words for "nobody answered" mean nothing to him. */
const messageOf = (e: unknown): string => (e instanceof TypeError ? 'The app did not answer. Is it still running?' : e instanceof Error ? e.message : String(e));
/** Without a voice the board still follows the sentences: a position stays long enough to read what was said about it. */
const readingTime = (text: string) => Math.min(8000, Math.max(2500, text.length * 55));

export function useCoachChat(setup: ChatSetup): CoachChat {
  const { mode, keep, daily, gameId, board, ready = [] } = setup;
  const live = useRef(setup);
  live.current = setup;

  const status = useCoachStatus((s) => s.status);
  const loadStatus = useCoachStatus((s) => s.load);
  useEffect(() => { void loadStatus(); }, [loadStatus]);
  const { mind, off } = useMind();
  const settings = useApp((s) => s.settings);

  // ----- the lines, kept while the app is open -----
  const [start] = useState(() => {
    const m = memory.get(keep);
    if (m && (!daily || m.day === today())) return m;
    return { id: keptTalk(keep) ?? newTalkId(), day: today(), lines: [] as ChatLine[] };
  });
  const [id, setId] = useState(start.id);
  const [lines, setLines] = useState<ChatLine[]>(start.lines);
  const all = useRef(lines);
  all.current = lines;
  const put = useCallback((...more: ChatLine[]) => setLines((l) => [...l, ...more]), []);
  useEffect(() => { if (lines.length) memory.set(keep, { id, day: today(), lines }); }, [keep, id, lines]);
  useEffect(() => {
    if (start.lines.length || keptTalk(keep) !== start.id) return;
    let gone = false;
    coachApi.session(start.id).then((s) => {
      if (gone) return;
      if (!s || s.ended || (s.mode ?? 'review') !== mode || (daily && !fromToday(s))) {
        // a talk of another day is over: what is worth remembering of it is written down on the server, as after "New talk"
        if (s && isOver(s)) void coachApi.end(s.id).catch(() => {});
        keepTalk(keep, null);
        setId((now) => (now === start.id ? newTalkId() : now));
      } else setLines((l) => (l.length ? l : linesOf(s)));
    }).catch(() => { /* the server did not answer: he starts with an empty page */ });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [turns, setTurns] = useState(0);
  const [problem, setProblem] = useState<CoachChat['problem']>(null);
  const [question, showQuestion] = useState<CoachQuestion | null>(null);
  /** The one that is open now, also before the page has drawn it. */
  const openNow = useRef<CoachQuestion | null>(null);
  const setQuestion = useCallback((q: CoachQuestion | null) => { openNow.current = q; showQuestion(q); }, []);
  const [saying, setSaying] = useState<string | null>(null);

  // ----- voice and microphone -----
  const [micOn, setMicOn] = useState(false);
  const speak = !!settings.coachAloud;
  const aloud = useAloud(speak || micOn, settings.coachVoice === 'chosen');
  const mic = useMic({ voiceIdle: aloud.idle, voiceStop: aloud.hold, onSwitch: setMicOn, onError: (text) => setProblem({ text }) });
  const quietSoon = useCallback((key: string) => { void aloud.idle().then(() => setSaying((s) => (s === key ? null : s))); }, [aloud]);

  // ----- the drawings on the board: the server worked them out, here is picked which to show -----
  const [shown, setShown] = useState<{ list: Drawing[]; n: number }>({ list: [], n: 0 });
  const show = useCallback((list: Drawing[]) => setShown((s) => ({ list, n: s.n + 1 })), []);
  const drawn = useRef<Drawing[]>([]);
  const boardFen = board?.fen;
  useEffect(() => {
    const d = boardFen ? drawingFor(boardFen, shown.list) : null;
    if (d) live.current.onAction?.({ type: 'draw', ...d });
  }, [boardFen, shown]);
  const silent = useRef({ turn: 0, chain: Promise.resolve(), fen: '', until: 0 });
  const newSilence = useCallback(() => { silent.current = { turn: silent.current.turn + 1, chain: Promise.resolve(), fen: '', until: 0 }; }, []);

  const open = !!question;
  useEffect(() => { live.current.onQuestion?.(open); }, [open]);
  useEffect(() => () => live.current.onQuestion?.(false), []);

  /** The board goes to the position a sentence is about, then its drawing is shown there. */
  const see = useCallback((l: ChatLine) => {
    const d = l.draw;
    if (!d) return;
    const now = live.current.board;
    if (now && !d.fens.includes(now.fen)) live.current.onGoTo?.(d.ply ?? l.ply, d.fens[0]);
    show([...drawn.current, d]);
  }, [show]);

  const onSentence = useCallback((l: ChatLine) => {
    put(l);
    const spokenNow = aloud.add(l.text, () => { mic.coachSpeaking(); setSaying(l.id); see(l); });
    if (spokenNow) return quietSoon(l.id);
    const st = silent.current;
    const turn = st.turn;
    st.chain = st.chain.then(async () => {
      if (silent.current.turn !== turn) return;
      const target = l.draw?.fens[0];
      if (target && st.fen && st.fen !== target) {
        const wait = st.until - Date.now();
        if (wait > 0) await new Promise((r) => { window.setTimeout(r, wait); });
        if (silent.current.turn !== turn) return;
      }
      see(l);
      if (target) {
        st.until = (st.fen === target ? Math.max(st.until, Date.now()) : Date.now()) + readingTime(l.text);
        st.fen = target;
      }
    });
  }, [put, aloud, mic, see, quietSoon]);

  // ----- one answer of the AI at a time: what he says meanwhile waits in line -----
  const queue = useRef<Promise<void>>(Promise.resolve());
  const run = useCallback(async (text: string, extra: { explain?: ProfileSpeed; said: ReturnType<typeof unheard> }) => {
    const { mode: m, gameId: g } = live.current;
    setProblem(null);
    aloud.hush();
    aloud.fresh();
    mic.coachStarted();
    drawn.current = [];
    newSilence();
    show([]);
    keepTalk(keep, id);
    let failed = '';
    const onEvent = (e: CoachEvent) => {
      if (e.type === 'sentence') {
        if (openNow.current && tellsAnswer(e.text, openNow.current)) setQuestion(null);
        return onSentence({ id: e.id, who: 'coach', text: e.text, ply: e.ply, fen: e.fen, draw: e.draw });
      }
      if (e.type === 'usage') {
        const s = useCoachStatus.getState();
        if (s.status) s.set({ ...s.status, spentTodayUsd: e.usage.todayUsd });
        return;
      }
      if (e.type === 'error') { failed = e.message; return; }
      if (e.type !== 'action') return;
      const a = e.action;
      if (a.type === 'question') setQuestion(a);
      else if (a.type === 'position') put({ id: `p${Date.now()}`, who: 'coach', text: a.title, position: a });
      else if (a.type === 'drill_saved') {
        const st = useApp.getState();
        if (!st.drills.some((x) => x.id === a.drill.id)) useApp.setState({ drills: [...st.drills, a.drill] });
        put({ id: `a${Date.now()}`, who: 'app', text: 'Saved with your mistakes to practise.' });
      } else if (a.type === 'draw') {
        const d = { arrows: a.arrows, squares: a.squares, fens: a.fens };
        drawn.current.push(d);
        setShown((s) => ({ list: [...s.list, d], n: s.n + 1 }));
      } else if (a.type === 'clear_drawings') {
        drawn.current = [];
        show([]);
        live.current.onAction?.(a);
      } else if (a.type !== 'note_added') live.current.onAction?.(a);
    };
    try {
      await coachApi.chat({
        sessionId: id, mode: m, gameId: m === 'review' ? g : undefined, message: text, board: live.current.board,
        ...(extra.said.length ? { said: extra.said } : {}), ...(extra.explain ? { explain: extra.explain } : {}),
      }, onEvent);
    } catch (e) {
      failed = messageOf(e);
    }
    if (failed) setProblem({ text: failed, again: () => void send.current(text, { ...extra, said: [] }) });
    mic.coachDone();
  }, [id, keep, aloud, mic, newSilence, show, onSentence, put, setQuestion]);
  const send = useRef<(text: string, extra: { explain?: ProfileSpeed; said: ReturnType<typeof unheard> }) => Promise<void>>(async () => {});
  send.current = (text, extra) => {
    setTurns((n) => n + 1);
    const next = queue.current.then(() => run(text, extra)).finally(() => setTurns((n) => n - 1));
    queue.current = next.catch(() => {});
    return next;
  };

  // ----- what he says -----
  /** What the coach says himself, never the same twice in a row. */
  const talked = useRef(noMemory());
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  /** The app says something by itself: at once, aloud when the voice is on, and the microphone listens again afterwards. */
  const tell = useCallback((words: string, says: readonly string[]) => {
    const n = Date.now();
    const answer = says.map((text, i): ChatLine => ({ id: `r${n}-${i}`, who: 'coach', text, own: true }));
    setProblem(null);
    aloud.hush();
    aloud.fresh();
    mic.coachStarted();
    put({ id: `o${n}`, who: 'you', text: words, own: true }, ...answer);
    for (const l of answer) if (aloud.add(l.text, () => { mic.coachSpeaking(); setSaying(l.id); })) quietSoon(l.id);
    mic.coachDone();
  }, [aloud, mic, put, quietSoon]);

  const ask = useCallback((r: ReadyAnswer, words = r.ask) => {
    setAsked((s) => new Set(s).add(r.id));
    tell(words, r.says);
  }, [tell]);

  const free = useCallback((text: string, explain?: ProfileSpeed) => {
    const said = unheard(all.current);
    put({ id: `o${Date.now()}`, who: 'you', text, ply: live.current.board?.ply, fen: live.current.board?.fen });
    void send.current(text, { said, explain });
  }, [put]);

  const more = useCallback((words: string, speed: ProfileSpeed) => free(words, speed), [free]);

  // ----- his answers to the coach's questions: on the board, with a button, or in words -----
  /** `said`: his words, when he gave the answer in words. */
  const answer = useCallback((ok: boolean, words: string, said?: string) => {
    if (!question) return;
    const right = question.kind !== 'safe' && question.answerSan ? sanToWords(question.answerSan) : '';
    setQuestion(null);
    const n = Date.now();
    put(...(said ? [{ id: `o${n}`, who: 'you' as const, text: said }] : []), { id: `a${n}`, who: 'app', text: ok ? 'Right!' : right ? `Not quite. The engine's answer: ${right}.` : 'Not quite.' });
    void send.current(`My answer: ${words}. (The app checked it: ${ok ? 'right' : 'wrong'}.)`, { said: [] });
  }, [question, put, setQuestion]);
  const answerMove = useCallback((q: CoachQuestion, uci: string, said?: string) => {
    const san = sanIn(q.fen, uci);
    const move = san ? sanToWords(san) : uci;
    answer(!!q.acceptedUci?.includes(uci), q.kind === 'threat' ? `the threat is ${move}` : move, said);
  }, [answer]);
  const answerSafe = useCallback((yes: boolean, said?: string) => answer(question?.safe === yes, yes ? 'yes, it is safe' : 'no, it is not safe', said), [answer, question]);
  const working = turns > 0;
  const ownerMove = useCallback((fenBefore: string, uci: string): boolean => {
    if (!question || working) return false;
    if (question.kind === 'best_move' && fenBefore === question.fen) {
      answerMove(question, uci);
      return false; // the move is played on the board too
    }
    if (question.kind !== 'threat' || !sanIn(question.fen, uci)) return false;
    answerMove(question, uci);
    return true;
  }, [question, working, answerMove]);

  const style = isStyle(settings.coachStyle) ? settings.coachStyle : 'straight';
  /** "The knight. Where does it go?": the piece he named, for this question. */
  const piece = useRef<{ q: CoachQuestion; is: PieceSymbol } | null>(null);
  const say = useCallback((text: string) => {
    const words = text.trim();
    if (!words) return;
    const a = question && answerOf(words, question, talker(style, talked.current), piece.current?.q === question ? piece.current.is : undefined);
    piece.current = question && a?.kind === 'tell' && a.piece ? { q: question, is: a.piece } : null;
    if (question && a) {
      if (a.kind === 'move') return answerMove(question, a.uci, words);
      if (a.kind === 'safe') return answerSafe(a.yes, words);
      if (a.kind === 'tell') return tell(words, [a.text]);
      setQuestion(null);
    }
    const known = readyFor(words, live.current.ready ?? [], mind === false);
    if (known) return ask(known, words);
    if (mind === false) return tell(words, NO_KEY(!!live.current.ready?.length, off));
    free(words);
  }, [question, style, answerMove, answerSafe, setQuestion, mind, off, ask, tell, free]);

  const pick = useCallback((l: ChatLine) => {
    newSilence();
    const now = live.current.board;
    if (l.draw) {
      drawn.current = [];
      show([l.draw]);
      if (now && !l.draw.fens.includes(now.fen)) live.current.onGoTo?.(l.draw.ply ?? l.ply, l.draw.fens[0]);
    } else if (l.fen || l.ply !== undefined) live.current.onGoTo?.(l.ply, l.fen);
  }, [newSilence, show]);

  const setSpeak = useCallback((on: boolean) => { void useApp.getState().saveSettings({ coachAloud: on }); }, []);

  const fresh = useCallback(() => {
    aloud.hold();
    mic.end();
    // the wrap-up of the old talk is written on the server; nothing here waits for it
    if (all.current.some((l) => l.who === 'you' && !l.own)) void coachApi.end(id).catch(() => {});
    memory.delete(keep);
    keepTalk(keep, null);
    drawn.current = [];
    newSilence();
    show([]);
    live.current.onAction?.({ type: 'clear_drawings' });
    setId(newTalkId());
    setLines([]);
    setAsked(new Set());
    setQuestion(null);
    setProblem(null);
    setSaying(null);
  }, [aloud, mic, id, keep, newSilence, show, setQuestion]);

  // he leaves while the coach is still answering: the whole answer is on the server, so it is read from there next time
  const busy = useRef(false);
  busy.current = working;
  useEffect(() => () => { if (busy.current) memory.delete(keep); newSilence(); }, [keep, newSilence]);

  return useMemo(() => ({
    id, lines, mind, working, problem, question, saying, say, ask, more, asked,
    answerSafe: (yes: boolean) => answerSafe(yes),
    giveUp: () => { setQuestion(null); free('Show me the answer.'); },
    ownerMove, pick, speak, canSpeak: aloud.can, setSpeak, mic: hasEars(status) ? mic : null, fresh,
  }), [id, lines, mind, working, problem, question, saying, say, ask, more, asked, answerSafe, setQuestion, free, ownerMove, pick, speak, aloud.can, setSpeak, status, mic, fresh]);
  // `ready` is read when he speaks (live.current)
  void ready;
}
