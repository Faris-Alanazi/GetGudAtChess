// The lesson about one game: which moments, the coach's voice, the engine that checks his answers, and what is kept of it
// (brain/store.ts). The steps run on useRunner.ts; the page (LessonView.tsx) only shows what stands here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { EnginePool } from '../../core/engine/pool';
import { workerUrlFor, type EngineKind } from '../../engine/files';
import { budgetsFor, parseStamp } from '../../engine/presets';
import { readEngineSettings } from '../../engine/settings';
import { useApp } from '../../store/useApp';
import { cachedLook, type Look } from '../../why/why';
import { habitFacts, oneMoreLike, spotCounts } from '../brain/habits';
import { askBoard } from '../brain/judge';
import { begin, momentNow, type Lesson, type LessonEvent, type LessonWords } from '../brain/lesson';
import { NODES } from '../brain/looks';
import { goodMoment, lessonMoments, momentId, storyOf, type GoodMoment, type LessonMoment } from '../brain/moments';
import { recordOf, seenBefore, useLessons } from '../brain/store';
import { isStyle, talker, type Style } from '../brain/talk';
import { testsFor, type WhatIf } from '../brain/whatIf';
import { saidMemory } from './said';
import { useRunner, type Runner } from './useRunner';

export interface RunningLesson extends Omit<Runner, 'restart'> {
  style: Style;
  setStyle: (s: Style) => void;
  /** The coach's sentences in the style of now. */
  words: () => LessonWords;
  /** The lesson's own engine. */
  look: Look;
  /** Another position of his with the same mistake; null when there is none, undefined while it is looked for. */
  more: LessonMoment | null | undefined;
  /** "Test me": the same idea on a board with one thing changed; undefined while they are worked out. */
  tests: WhatIf[] | undefined;
  /** Something he did well in this game: shown on the board at the start. */
  good: GoodMoment | null;
}

/** A test is only asked when its answer is clear, so half the look of an answer of his is enough. */
const TEST_NODES = NODES / 2;

export function useLesson(game: GameRecord, analysis: GameAnalysis): RunningLesson {
  const settings = useApp((s) => s.settings);
  const saveSettings = useApp((s) => s.saveSettings);
  const style: Style = isStyle(settings.coachStyle) ? settings.coachStyle : 'straight';

  // what the coach knows, read once when the lesson opens: a game checked meanwhile does not change it half-way
  const [facts] = useState(() => {
    const { games, analyses } = useApp.getState();
    const counts = spotCounts(games, analyses);
    return { counts, moments: lessonMoments(game, analysis, counts.top), story: storyOf(game, analysis), good: goodMoment(analysis) };
  });
  const wordsIn = useCallback((s: Style): LessonWords => ({
    talk: talker(s, saidMemory), story: facts.story, good: facts.good, habit: (m, again) => habitFacts(m, again, facts.counts),
  }), [facts]);

  const voice = useRef(style);
  voice.current = style;

  // ----- the engine: one for the whole lesson, started before the first question -----
  const { engine } = readEngineSettings(settings);
  // an engine and what it has looked at so far belong together: a new one starts with an empty memory
  const running = useRef<{ kind: EngineKind; pool: EnginePool; look: Look } | null>(null);
  const look = useMemo<Look>(() => {
    // what the check of the game already knows is not searched again
    const nodes = budgetsFor(parseStamp(analysis.budgetVersion)?.strength ?? 'standard').pass2Nodes;
    const known = analysis.moves.flatMap((m) => (m.lines?.length ? [{ fen: m.fenBefore, lines: m.lines, o: { nodes, multipv: m.lines.length } }] : []));
    return (fen, o) => {
      if (running.current?.kind !== engine) {
        running.current?.pool.terminate();
        const pool = new EnginePool(1, workerUrlFor(engine, false));
        running.current = { kind: engine, pool, look: cachedLook((f, x) => pool.analyse(f, x), known) };
      }
      return running.current.look(fen, o);
    };
  }, [analysis, engine]);
  useEffect(() => () => { running.current?.pool.terminate(); running.current = null; }, []);
  useEffect(() => {
    // the first look starts the engine. The question about their threat needs their strongest move there: it is looked
    // up while he reads. Should the engine not start, he is told when he answers.
    const ahead = facts.moments.filter((m) => m.ask === 'threat');
    for (const m of ahead.length ? ahead : facts.moments.slice(0, 1)) void look(askBoard(m), { nodes: NODES, multipv: 1 }).catch(() => {});
  }, [look, facts]);

  // ----- the steps -----
  const words = useCallback(() => wordsIn(voice.current), [wordsIn]);
  const { restart, ...runner } = useRunner(() => begin(facts.moments, wordsIn(style)), look, words, keep);
  const { lesson, now } = runner;
  /** Kept as soon as a moment is through, and at the end; looking at one again changes nothing. */
  function keep(was: Lesson, next: Lesson, e: LessonEvent) {
    const through = next.stage === 'why' && was.stage !== 'why' && e.type !== 'goto';
    if (!through && !(next.over && !was.over)) return;
    const { lessons, save } = useLessons.getState();
    const old = lessons.find((x) => x.id === game.id);
    // a lesson begun again replaces the finished one only when it is finished too
    if (!old?.done || next.over) void save(recordOf(next, game.id, voice.current, Date.now(), old));
  }

  // ----- "One more like it": looked for once the reason is out -----
  const m = momentNow(lesson);
  const [more, setMore] = useState<{ id: string; m: LessonMoment | null } | null>(null);
  const at = lesson.stage === 'why' && m ? momentId(m) : null;
  useEffect(() => { void useLessons.getState().load(); }, []);
  useEffect(() => {
    if (!at) return;
    const t = window.setTimeout(() => {
      const l = now.current;
      const here = momentNow(l);
      if (!here) return;
      const { games, analyses } = useApp.getState();
      const seen = seenBefore(useLessons.getState().lessons);
      for (const x of l.moments) seen.add(momentId(x));
      setMore({ id: at, m: oneMoreLike(here, games, analyses, seen) });
    }, 50);
    return () => window.clearTimeout(t);
  }, [at, lesson.moments.length]);

  // ----- "Test me": worked out while he thinks about the moment. His own answers always go first -----
  const [tests, setTests] = useState<{ id: string; list: WhatIf[] } | null>(null);
  const on = m && lesson.stage !== 'hello' && lesson.stage !== 'end' ? momentId(m) : null;
  useEffect(() => {
    if (!on || !m) return;
    let alive = true;
    const patient: Look = async (fen, o) => {
      while (alive && now.current.busy) await new Promise((r) => { window.setTimeout(r, 150); });
      return look(fen, o);
    };
    testsFor(m, patient, TEST_NODES, () => alive).then((list) => { if (alive) setTests({ id: on, list }); }, () => { /* no engine, no tests */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, look]);

  function setStyle(s: Style) {
    if (s === style) return;
    voice.current = s;
    void saveSettings({ coachStyle: s });
    // before the first question he hears the new voice at once; later it is there from the next sentence on
    if (now.current.stage === 'hello') restart(begin(facts.moments, wordsIn(s)));
  }

  return {
    ...runner, style, setStyle, words, look,
    more: at && more?.id === at ? more.m : undefined, good: facts.good,
    tests: on && tests?.id === on ? tests.list : undefined,
  };
}
