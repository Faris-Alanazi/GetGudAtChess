// The trainer: what the Train page and every practice session use. This file only
// gathers what is saved and hands it to the pure parts: level.ts (how good he is), memory.ts (what comes back when),
// session.ts and mixed.ts (what is asked next), safe.ts (the safe rounds), store.ts (saving). Today's 30 minutes, which the
// trainings together fill, are in day.ts and days.ts.
import { useEffect, useMemo, useRef } from 'react';
import type { GameAnalysis, GameRecord, SpotId } from '../contracts/types';
import { checkedDrills, gradeDrill, uncheckedDrills } from '../core/drills';
import { recentSpots, SPOTS } from '../eval';
import { rushStart } from '../rush/picker';
import { useRush } from '../rush/store';
import type { RushRun } from '../rush/types';
import { useApp } from '../store/useApp';
import { askForScan, dangerOkFrom, shouldAskForScan, useVisionChecks } from '../store/visionChecks';
import { trainDay } from './day';
import { levelOf, ratedAnswers, themeLevels } from './level';
import { pickLooks, pickLookStretch } from './look';
import { dayKey, dayStart, isDue } from './memory';
import { ofGames } from './safe';
import { planSession } from './session';
import type { OwnPosition, Sources } from './slots';
import { useTrainerStore } from './store';
import type { ItemResult, Level, Session, Trainer, TrainerAnswer, TrainerItem } from './types';

export type * from './types';

/** How many weak spots are offered to aim at. */
const AIMS_SHOWN = 5;
/** A game needs this many moves (both sides) before board vision asks about it. */
const LOOK_MOVES = 12;
/** No training goes on for longer than this. */
const LATELY = 3 * 3_600_000;

/**
 * The weak spots he can aim at: the same list, in the same order, as "Your weak spots" on the Progress page (his latest 100
 * counted games), and after it the two kinds that have no pattern of their own. Calm weaker moves cannot be aimed at.
 */
function aimsOf(games: GameRecord[], analyses: Record<string, GameAnalysis>): SpotId[] {
  const all = recentSpots(games, analyses, { speed: 'all' }).map((s) => s.spot).filter((s) => !s.startsWith('better.'));
  return [...all.filter((s) => SPOTS[s].named).slice(0, AIMS_SHOWN), ...all.filter((s) => !SPOTS[s].named)];
}

/** He knew it: right, without a hint, and he saw their reply when he was asked for it. */
const clean = (r: ItemResult): boolean => r.ok && !r.hint && r.sawWhy !== false;

/** His level when a session was planned, for the "before and after" at its end. */
const began = new WeakMap<Session, Level>();

/** The level from everything that is saved now (also what was saved after the page last drew itself). */
function levelNow(runs: RushRun[] = useRush.getState().runs, answers: TrainerAnswer[] = useTrainerStore.getState().answers) {
  const now = Date.now();
  const rated = ratedAnswers(answers, runs);
  const level = levelOf(rated, now);
  return { level, themes: themeLevels(rated, level, now) };
}

async function saveAnswer(mode: Parameters<Trainer['answer']>[0], item: TrainerItem, result: ItemResult): Promise<void> {
  const store = useTrainerStore.getState();
  const at = Date.now();
  const own = item.kind === 'puzzle' && item.puzzle.source === 'own';
  const answer: TrainerAnswer = {
    id: `${at}:${item.id}`, at, mode, kind: item.kind, itemId: item.id, why: item.why, ok: result.ok, ms: Math.round(result.ms),
    ...(item.kind === 'puzzle' && !own ? { rating: item.puzzle.rating, themes: item.puzzle.themes } : {}),
    ...(item.spot ? { spot: item.spot } : {}),
    ...(result.hint ? { hint: true } : {}),
    ...(item.kind === 'safe' ? { safe: item.round.safe, said: result.said, sawWhy: result.sawWhy } : {}),
  };
  if (own) {
    // his own position keeps its own schedule (on the position itself), never a card as well
    const drill = useApp.getState().drills.find((d) => `own:${d.id}` === item.id);
    if (drill) store.waitFor(useApp.getState().saveDrill(gradeDrill(drill, clean(result), answer.ms, at)).catch((e: unknown) => useTrainerStore.setState({ error: String(e) })));
  }
  await store.saveAnswer(answer, own || item.kind === 'look' ? undefined : { id: item.id, kind: item.kind === 'safe' ? 'safe' : 'puzzle', clean: clean(result) });
}

export function useTrainer(): Trainer {
  const ready = useApp((s) => s.ready);
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const drills = useApp((s) => s.drills);
  const drillChecks = useApp((s) => s.drillChecks);
  const visionChecks = useApp((s) => s.visionChecks);
  const attempts = useApp((s) => s.visionAttempts);
  const rush = useRush();
  const { answers, cards, rounds: checked, loaded, error, load, loadRounds } = useTrainerStore();
  const { load: loadRuns, loadPack, pack, runs } = rush;
  useEffect(() => { void load(); void loadRuns(); void loadPack(); }, [load, loadRuns, loadPack]);

  // the background check: his positions and the safe rounds. New rounds are read as they come, and a job that rests
  // while something waits is asked to go on.
  const job = useVisionChecks();
  const mistakesWaiting = useMemo(() => uncheckedDrills(drills, drillChecks), [drills, drillChecks]);
  const waiting = mistakesWaiting + (job?.safeWaiting ?? 0);
  const idle = !!job && !job.running;
  const askedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!shouldAskForScan({ waiting, jobIdle: idle, askedFor: askedFor.current })) return;
    askedFor.current = waiting;
    void askForScan();
  }, [waiting, idle]);
  const safeReady = job?.safeReady;
  useEffect(() => {
    if (loaded && safeReady !== undefined) void loadRounds().catch(() => {});
  }, [loaded, safeReady, loadRounds]);

  const { level, themes } = useMemo(() => levelNow(runs, answers), [runs, answers]);
  const rounds = useMemo(() => ofGames(checked, games), [checked, games]);
  const aims = useMemo(() => aimsOf(games, analyses), [games, analyses]);
  const own = useMemo<OwnPosition[]>(() => {
    const costs = new Map(Object.values(analyses).flatMap((a) => a.ledger.map((e) => [e.id, e.cost] as const)));
    const played = new Map(games.map((g) => [g.id, g.playedAt]));
    return checkedDrills(drills, drillChecks).map((drill) => ({ drill, cost: costs.get(drill.id) ?? 0, playedAt: played.get(drill.gameId) ?? 0 }));
  }, [games, analyses, drills, drillChecks]);
  const byId = useMemo(() => new Map((pack ?? []).map((p) => [p.id, p])), [pack]);
  const seen = useMemo(() => new Set([...answers.map((a) => a.itemId), ...runs.flatMap((r) => r.items.map((i) => i.puzzleId))]), [answers, runs]);
  // what he was asked today; `day` makes it new when the training day turns, but what he was asked a short while ago stays in
  // it: he may be in the middle of a training
  const day = trainDay(Date.now());
  const askedToday = useMemo(() => {
    const now = Date.now();
    const today = (at: number) => trainDay(at) === day || now - at < LATELY;
    return new Set([...answers.filter((a) => today(a.at)).map((a) => a.itemId), ...runs.filter((r) => today(r.at)).flatMap((r) => r.items.map((i) => i.puzzleId))]);
  }, [answers, runs, day]);

  function sources(now: number): Sources {
    const look = { games, analyses, attempts, dangerOk: dangerOkFrom(visionChecks), now };
    return {
      now, rng: Math.random, level, themes, pool: pack ?? [], puzzle: (id) => byId.get(id), own, rounds, cards: Object.values(cards), seen, today: askedToday, aims,
      looks: (n) => (n === 'stretch' ? pickLookStretch(look, Math.random) : pickLooks(look, n, Math.random)),
    };
  }

  const lookReady = useMemo(() => games.some((g) => (analyses[g.id]?.moves.length ?? 0) >= LOOK_MOVES), [games, analyses]);
  // what he can practise now; `midnight` makes it new when more has become due
  const midnight = dayKey(Date.now());
  const counts = useMemo(() => {
    const now = Date.now();
    return {
      mistakes: own.filter((o) => o.drill.attempts === 0 || (!askedToday.has(`own:${o.drill.id}`) && isDue(o.drill.dueAt, now))).length,
      safe: rounds.filter((r) => !seen.has(r.id) || (!askedToday.has(r.id) && cards[r.id] && isDue(cards[r.id].dueAt, now))).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midnight, own, rounds, cards, seen, askedToday]);
  return {
    loading: !ready || !loaded || !rush.loaded || pack === null,
    error: error ?? rush.error,
    level,
    ready: {
      mistakes: counts.mistakes, mistakesWaiting,
      safe: counts.safe, safeWaiting: job?.safeWaiting ?? 0,
      look: lookReady, puzzles: pack?.length ?? 0,
    },
    runs,
    start(mode, opts = {}) {
      const session = planSession(mode, sources(Date.now()), { aims: opts.aims });
      began.set(session, level);
      return session;
    },
    answer: saveAnswer,
    async finish(session, done, run) {
      await useTrainerStore.getState().settled();
      const before = began.get(session) ?? level;
      if (run) await rush.save({ ...run, start: rushStart(before.rating) });
      const at = Date.now();
      const missed = new Set(done.filter((d) => d.item.kind !== 'look' && !clean(d.result)).map((d) => d.item.id));
      return {
        right: done.filter((d) => d.result.ok).length, total: done.length, before, after: levelNow().level,
        back: missed.size, ...(missed.size ? { nextAt: dayStart(at, 1) } : {}),
      };
    },
  };
}
