// He talks to the coach in a lesson, or while he plays a game with him. Everything he says stands on the page at once and is dealt
// with one thing after another: the rules read it (brain/hear), and what they are not sure about goes to the coach's AI, when
// there is one. Whatever it is, the coach keeps his own question in mind: an answer closes it, anything else gets a reply and
// the question comes back.
// He can press a button at any time; then what the AI was still thinking about is dropped, because he has gone on. No React and
// no network here: the lesson, the engine and the AI are passed in, so all of it is tested with fakes.
import type { Look } from '../../why/why';
import { askBoard, lastMove, writeMove } from '../brain/judge';
import { hiddenIn, momentNow, openKind, testNow, type Lesson, type LessonEvent, type LessonWords, type SayItem } from '../brain/lesson';
import { hear } from '../brain/hear/hear';
import { tryOut } from '../brain/hear/replies';
import { earOf, heardOf, respond, type Doing, type Page, type PageButton } from '../brain/hear/respond';
import { sure, type Ear, type Hearing } from '../brain/hear/types';
import { MIND_SAYS, type Style } from '../brain/talk';
import { testQuestion } from '../brain/whatIf';
import type { CoachEvent, LessonStep, LessonTurn, SentenceDraw } from '../protocol';
import { NODES } from '../brain/looks';

/** The page as it stands when he says something. */
export interface PageNow extends Omit<Page, 'ai'> {
  /** The board he looks at once the answer is out. */
  sees?: Ear['sees'];
}

export interface TalkDeps {
  now: () => Lesson;
  act: (e: LessonEvent) => void;
  /** A move he named, checked like one he played. In a game that goes on: it is played. */
  answer: (uci: string) => void;
  showMe: () => void;
  /** Nothing moves by itself while he talks (a wrong try goes back after a moment), and afterwards it may again. */
  pause: () => void;
  goOn: () => void;
  words: () => LessonWords;
  page: () => PageNow;
  press: (b: PageButton) => void;
  setStyle: (s: Style) => void;
  look: Look;
  /** Plays a line out on the board. */
  show: (fen: string, moves: string[]) => void;
  /** What a sentence of the coach names, drawn on the board while he says it. */
  draw: (d: SentenceDraw) => void;
  /** The coach's AI; null: there is no key, or he does not want it. */
  ai: () => AskAi | null;
  /** There is a key, whether he wants it used or not. */
  hasKey?: () => boolean;
  /** What the coach is busy with: the engine looks, or his AI thinks. */
  onBusy: (b: Busy) => void;
  /** The AI could not be asked, in plain words; null: it works again. */
  onProblem: (text: string | null) => void;
  /** Everything he said is dealt with: that many things. */
  onQuiet: (n: number) => void;
}
export type Busy = 'look' | 'think' | null;
/** Null: no moment is on the page, he talks about the game he is playing. `said`: what the AI has not heard yet of such a talk. */
export type AskAi = (message: string, turn: LessonTurn | null, onEvent: (e: CoachEvent) => void, signal: AbortSignal, said: { who: 'coach' | 'you'; text: string }[]) => Promise<void>;

/** The AI has this long; then the rules answer. */
export const AI_MS = 45_000;
/** The engine has this long for a move of his before the next words are read. */
const ENGINE_MS = 20_000;
/** After this many failures in a row the AI is left alone for a while: he does not wait for nothing each time. */
const TRIES = 2;
const REST_MS = 60_000;
/** The words of the talk that go along (the server reads the last 12). */
const LINES = 12;

const messageOf = (e: unknown): string => (e instanceof TypeError ? 'The app did not answer. Is it still running?' : e instanceof Error ? e.message : String(e));

/** Where the lesson stands: something else means that he has gone on. What is only said does not change it. */
export function placeOf(l: Lesson): string {
  const r = l.runs[l.i];
  return [l.stage, l.i, l.moments.length, r?.mind ?? '', r?.tries.length ?? 0, r?.hint ?? false, r?.found ?? '', l.test?.k ?? '', l.test?.said ?? '', l.over].join('|');
}

/** What was understood of his last answer in words, for "that's not what I meant". */
export function tookOf(l: Lesson): string | null {
  const { was } = l;
  const m = was && was.moments[was.i];
  if (!was || !m) return null;
  const kind = openKind(was), r = l.runs[was.i];
  if (kind === 'mind') return r?.mind ? MIND_SAYS[r.mind] : null;
  if (kind === 'test') return l.test?.said === undefined ? null : l.test.said ? 'yes' : 'no';
  if (kind === 'plan' || kind === 'fear') return l.demo ? writeMove(l.demo.start, l.demo.uci) : 'I\'m not sure';
  const uci = r?.tries.at(-1);
  return uci ? writeMove(askBoard(m), uci) : null;
}

/** Where the lesson stands, for the server. `before`: the number of his words in the talk: they go along by themselves. */
export function turnOf(l: Lesson, style: Style, fen: string, before = Infinity): LessonTurn | null {
  const m = momentNow(l);
  if (!m) return null;
  const kind = openKind(l), t = testNow(l), tries = l.runs[l.i].tries;
  const open = (k: typeof kind): LessonTurn['open'] => (k === null || k === 'mind' || k === 'test' ? k : k === 'plan' ? 'show_plan' : k === 'fear' ? 'show_fear' : 'find');
  const took = tookOf(l);
  return {
    ply: m.ply, i: l.i + 1, of: l.moments.length, style, open: open(kind), ...(!kind && hiddenIn(l) ? { hidden: true } : {}), ...(l.asked ? { asked: l.asked } : {}),
    talk: l.says.filter((s) => s.id < before).slice(-LINES).map(({ who, text }) => ({ who, text })), fen,
    ...(tries.length ? { tries } : {}), ...(kind === 'test' && t ? { test: { fen: t.fen, uci: t.uci, question: testQuestion(t) } } : {}),
    ...(took ? { before: { open: open(openKind(l.was!)), ...(l.was!.asked ? { asked: l.was!.asked } : {}), took } } : {}),
  };
}

export class LessonTalk {
  private line: { words: string; id: number }[] = [];
  private running = false;
  private asking: AbortController | null = null;
  private failures = 0;
  private failedAt = 0;
  private gone = false;
  /** All that was said, also what his next move has wiped off the page; and the lines the AI has said or read in the talk about the game. */
  private log: SayItem[] = [];
  private known = new Set<number>();

  constructor(private d: TalkDeps) {}

  /** What stands on the page. Every line has a number of its own, counted through the whole talk. */
  hear(says: readonly SayItem[]): void {
    const top = this.log.at(-1)?.id ?? 0;
    this.log.push(...says.filter((s) => s.id > top));
  }

  /** He has said something. */
  say(text: string): void {
    const words = text.trim();
    if (!words || this.gone) return;
    this.d.pause();
    this.d.act({ type: 'said', text: words });
    this.line.push({ words, id: this.d.now().last ?? 0 });
    void this.run();
  }

  /** He leaves the lesson. */
  end(): void {
    this.gone = true;
    this.line = [];
    this.asking?.abort();
  }
  /** The page is there (again): StrictMode mounts twice. */
  begin(): void { this.gone = false; }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let n = 0;
    try {
      while (this.line.length && !this.gone) {
        await this.settled();
        const next = this.line.shift();
        if (!next) break;
        n++;
        await this.handle(next.words, next.id, 0);
        // a move he named: the coach says what he thinks of it before anything goes on
        await this.settled();
      }
    } finally {
      this.running = false;
      if (!this.gone) { this.d.goOn(); this.d.onQuiet(n); }
    }
  }

  /** The page shows what was said last, and the engine is through with his last move: only then are the next words read. */
  private async settled(): Promise<void> {
    const end = Date.now() + ENGINE_MS;
    do await new Promise((r) => { setTimeout(r, 40); }); while (this.d.now().busy && !this.gone && Date.now() < end);
  }

  private async handle(words: string, id: number, again: number): Promise<void> {
    const l = this.d.now();
    const { sees, ...page } = this.d.page();
    const h = hear(words, earOf(l, sees));
    const rests = this.failures >= TRIES && Date.now() - this.failedAt < REST_MS;
    const ai = !!this.d.ai() && !rests && (!!momentNow(l) || !!l.live);
    await this.carry(respond(h, words, l, this.d.words(), { ...page, ai, ...(ai ? {} : this.silent()) }), words, id, again, h);
  }

  /** Why the AI says nothing though there is a key. */
  private silent(): Pick<Page, 'silent'> {
    return this.d.ai() ? { silent: 'down' } : this.d.hasKey?.() ? { silent: 'off' } : {};
  }

  private async carry(todo: readonly Doing[], words: string, id: number, again: number, h: Hearing): Promise<void> {
    const { d } = this;
    for (const x of todo) {
      if (this.gone) return;
      if ('act' in x) d.act(x.act);
      else if ('answer' in x) d.answer(x.answer);
      else if ('showMe' in x) d.showMe();
      else if ('page' in x) d.press(x.page);
      else if ('style' in x) this.restyle(x.style);
      else if ('look' in x) await this.tryIt(x.look);
      else if ('again' in x) { if (again < 2) await this.handle(x.again, id, again + 1); }
      else await this.ask(words, id, again, h);
    }
  }

  private restyle(s: Style): void {
    const hello = this.d.now().stage === 'hello';
    this.d.setStyle(s);
    // before the first question the page greets him anew, in the new voice
    if (!hello) this.d.act({ type: 'reply', text: this.d.words().talk.styleNow(), back: true });
  }

  /** "What if I take back?": the engine looks, the coach says what comes of it, and the board shows it. */
  private async tryIt({ fen, uci }: { fen: string; uci: string }): Promise<void> {
    const { d } = this;
    const l = d.now(), m = momentNow(l), at = placeOf(l);
    if (!m) return;
    d.onBusy('look');
    const t = await tryOut(fen, uci, m.color, d.look, NODES, lastMove(m, fen)).catch(() => undefined);
    d.onBusy(null);
    if (this.gone || placeOf(d.now()) !== at) return;
    const { talk } = d.words();
    if (!t) return d.act({ type: 'reply', text: t === undefined ? talk.noLook() : talk.cantPlay() });
    d.act({ type: 'reply', text: t.say });
    d.show(fen, t.line);
  }

  private async ask(words: string, id: number, again: number, h: Hearing): Promise<void> {
    const { d } = this;
    const l = d.now(), at = placeOf(l);
    const ask = d.ai();
    const turn = ask && turnOf(l, d.words().talk.style, d.page().fen, id);
    /** By the rules alone. */
    const alone = () => this.carry(respond(h, words, d.now(), d.words(), { ...d.page(), ai: false, ...this.silent() }), words, id, again, h);
    if (!ask || (!turn && !l.live)) return alone();
    this.hear(l.says);
    // the newest of what it has not heard; what is older than that is let go, and never comes later out of its order
    const unheard = turn ? [] : this.log.filter((s) => s.id < id && !this.known.has(s.id));
    const news = unheard.slice(-LINES);

    const stop = new AbortController();
    this.asking = stop;
    const gone = () => this.gone || placeOf(d.now()) !== at;
    let step: LessonStep | null = null, said = false, failed = '', late = false;
    const own: number[] = [];
    const say = (text: string) => {
      said = true;
      d.act({ type: 'reply', text });
      own.push(d.now().last ?? 0);
    };
    const onEvent = (e: CoachEvent) => {
      // after a step nothing more counts; and once he has gone on, nothing at all
      if (stop.signal.aborted || step) return;
      if (gone()) return stop.abort();
      if (e.type === 'error') failed = e.message;
      else if (e.type === 'sentence') {
        say(e.text);
        if (e.draw) d.draw(e.draw);
      } else if (e.type === 'action' && e.action.type === 'lesson') {
        if (e.action.say) say(e.action.say);
        step = e.action.step;
      } else if (e.type === 'action' && e.action.type === 'show_line') {
        said = true;
        d.show(e.action.startFen, e.action.moves.map((x) => x.uci));
      } else if (e.type === 'action' && e.action.type === 'draw') d.draw(e.action);
    };
    const clock = setTimeout(() => { late = true; stop.abort(); }, AI_MS);
    d.onBusy('think');
    try {
      await ask(words, turn, onEvent, stop.signal, news.map(({ who, text }) => ({ who, text })));
    } catch (e) {
      if (late) failed = 'The coach\'s AI took too long.';
      else if (!stop.signal.aborted) failed = messageOf(e);
    } finally {
      clearTimeout(clock);
      this.asking = null;
      if (!this.gone) d.onBusy(null);
    }
    if (gone()) return;
    if (failed && !step && !said) {
      this.failures++;
      this.failedAt = Date.now();
      d.onProblem(failed);
      return alone();
    }
    this.failures = 0;
    d.onProblem(null);
    if (!turn) for (const n of [...unheard.map((s) => s.id), id, ...own]) this.known.add(n);
    if (step) return this.doStep(step, words, id, again, h);
    if (!said) return alone();
    // the question he has not answered yet comes back, in a line of its own
    if (openKind(d.now())) d.act({ type: 'reply', text: '', back: true });
  }

  private async doStep(step: LessonStep, words: string, id: number, again: number, h: Hearing): Promise<void> {
    const { d } = this;
    const l = d.now();
    // "no, I meant the other one": the question before is open again, and the same words are read once more
    if (step.do === 'back' && l.was) {
      d.act({ type: 'notThat', more: true });
      return again < 1 ? this.handle(words, id, again + 1) : undefined;
    }
    await this.carry(respond(sure(heardOf(step, l)), words, l, d.words(), { ...d.page(), ai: false, ...this.silent() }), words, id, again, h);
  }
}
