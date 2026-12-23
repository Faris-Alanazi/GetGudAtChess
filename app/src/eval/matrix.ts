import type {
  GameAnalysis, GameRecord, Headline, LeakCause, Matrix, MoveRecord, Phase, ProfileSpeed,
  ScoreUnit, SkillScore, Umbrella,
} from '../contracts/types';
import {
  ACCURACY_SCALE, MIN_EVENTS, MIN_PLIES_FOR_MATRIX, MISTAKE_LOSS, RECENCY, SESSION_GAP_MS, SPEED_BANDS,
} from '../contracts/config';
import { followBook, type Book } from '../core/openings';
import { accuracySums, scaledAccuracy } from '../core/win';
import { effectiveN, gameWeights, weightedMean, weightedStd, wilson, type Sample } from './stats';
import { SKILL_NAMES, TAG_NAMES, UMBRELLA_NAMES } from './names';

// ---------- eligibility and weights ----------

/** A game that counts for the evaluation once it is analysed: blitz or rapid, long enough, not played with the coach. */
export function countsForEvaluation(g: GameRecord): boolean {
  return (g.speed === 'blitz' || g.speed === 'rapid') && !g.coached && g.plyCount >= MIN_PLIES_FOR_MATRIX;
}

export function eligibleGames(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed,
): GameRecord[] {
  return games.filter((g) => !!analyses[g.id] && countsForEvaluation(g) && (speed === 'all' || g.speed === speed));
}

/** Game weights; every game weighs 1 when not weighted. */
export function weightsFor(games: GameRecord[], weighted: boolean, halfLife: number): Map<string, number> {
  if (weighted) return gameWeights(games, halfLife);
  return new Map(games.map((g) => [g.id, 1]));
}

// ---------- skill builders ----------

type Bd = NonNullable<SkillScore['breakdown']>[number];
interface Def { id: string; unit: ScoreUnit; higherIsBetter: boolean; }

function statusOf(n: number): SkillScore['status'] {
  return n >= MIN_EVENTS.headline ? 'ok' : n > 0 ? 'early' : 'none';
}

function base(def: Def, value: number | null, n: number, breakdown?: Bd[]): SkillScore {
  const nm = SKILL_NAMES[def.id] ?? { name: def.id, help: '' };
  const s: SkillScore = {
    id: def.id, name: nm.name, help: nm.help, unit: def.unit, higherIsBetter: def.higherIsBetter,
    n, status: statusOf(n), value: n > 0 ? value : null,
  };
  if (breakdown && breakdown.length) s.breakdown = breakdown;
  return s;
}

/** Percent rate: samples carry x in 0..1. Range from Wilson on the effective sample size. */
function pctSkill(id: string, higherIsBetter: boolean, s: Sample[], breakdown?: Bd[]): SkillScore {
  const p = weightedMean(s);
  const out = base({ id, unit: 'percent', higherIsBetter }, p === null ? null : p * 100, s.length, breakdown);
  if (p !== null) {
    const ne = effectiveN(s);
    const r = wilson(p * ne, ne);
    out.low = r.low * 100;
    out.high = r.high * 100;
    if (ne > 0) out.se = Math.sqrt((p * (1 - p)) / ne) * 100;
  }
  return out;
}

/** Weighted mean of x (use x = 0 or 100 for per-100-move rates). */
function meanSkill(id: string, unit: ScoreUnit, higherIsBetter: boolean, s: Sample[], breakdown?: Bd[]): SkillScore {
  const out = base({ id, unit, higherIsBetter }, weightedMean(s), s.length, breakdown);
  const sd = weightedStd(s);
  const ne = effectiveN(s);
  if (sd !== null && ne > 1) out.se = sd / Math.sqrt(ne);
  return out;
}

/**
 * Part-of-game accuracy over many games: every move counts once (the samples are each game's raw average, weighted
 * by game weight × its move weights), then the same curve as one game's accuracy (core/win.ts scaledAccuracy).
 * `n` stays the number of games; `moves` says how many moves are behind it.
 */
function phaseAccuracySkill(id: string, s: Sample[], moves: number): SkillScore {
  const raw = weightedMean(s);
  const out = base({ id, unit: 'percent', higherIsBetter: true }, raw === null ? null : scaledAccuracy(raw), s.length);
  out.moves = moves;
  if (raw !== null && s.length > 1) {
    // standard error of a pooled average (a ratio estimate), carried through the curve
    let sw = 0;
    for (const x of s) sw += x.w;
    let v = 0;
    for (const x of s) v += (x.w / sw) ** 2 * (x.x - raw) ** 2;
    const slope = ACCURACY_SCALE.k * ACCURACY_SCALE.p * Math.max(1e-6, 100 - raw) ** (ACCURACY_SCALE.p - 1);
    out.se = Math.sqrt(v) * slope;
  }
  return out;
}

function bdPct(label: string, s: Sample[]): Bd | null {
  const m = weightedMean(s);
  return m === null ? null : { label, value: m * 100, unit: 'percent', n: s.length };
}
function bdMean(label: string, unit: ScoreUnit, s: Sample[]): Bd | null {
  const m = weightedMean(s);
  return m === null ? null : { label, value: m, unit, n: s.length };
}
const keep = (xs: (Bd | null)[]): Bd[] => xs.filter((x): x is Bd => x !== null);
const b = (v: boolean): number => (v ? 1 : 0);

// ---------- helpers over a game ----------

const SAFETY_CAUSES: LeakCause[] = ['allowed_mate', 'hung_piece', 'walked_into_tactic', 'missed_threat'];

/** The player's moves that count: not already decided. */
function countedMoves(a: GameAnalysis): MoveRecord[] {
  return a.moves.filter((m) => m.isPlayer && !m.decided);
}
function hasClock(a: GameAnalysis): boolean {
  return a.moves.some((m) => m.isPlayer && m.clockState !== 'unknown');
}
function score(g: GameRecord): number {
  return g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0;
}
/** Rough start time: end minus about one full base time plus increments used. */
function estStart(g: GameRecord): number {
  return g.playedAt - (g.baseSeconds + (g.plyCount / 2) * g.incrementSeconds) * 1000;
}

// ---------- the matrix ----------

/**
 * Every skill and the big picture over the counted games. `book`: the list of known openings (store/book.ts); when
 * given, a book move is not counted as a slip or a mistake, as on the game report.
 */
export function computeMatrix(
  gamesIn: GameRecord[], analyses: Record<string, GameAnalysis>,
  opts: { speed: ProfileSpeed; weighted?: boolean; book?: Book | null },
): Matrix {
  const weighted = opts.weighted ?? true;
  const book = opts.book ?? null;
  const games = eligibleGames(gamesIn, analyses, opts.speed).sort((x, y) => x.playedAt - y.playedAt);
  const W = weightsFor(games, weighted, RECENCY.halfLifeGames);
  const WC = weightsFor(games, weighted, RECENCY.halfLifeClock);

  // sample buckets
  const S = () => [] as Sample[];
  // part-of-game accuracy: x = a game's raw average in that part, w = game weight × its move weights there
  const openRes = S(), phaseAcc: Record<Phase, Sample[]> = { opening: S(), middlegame: S(), endgame: S() };
  const phaseMoves: Record<Phase, number> = { opening: 0, middlegame: 0, endgame: 0 };
  const habits = S(), hDev = S(), hCastle = S(), hQueen = S(), hTwice = S();
  const mgClean = S(), egClean = S(), egRes = S(), egResLow = S();
  const stalemateFree = S();
  const safety = S();
  const safetyByCause: Record<string, Sample[]> = {};
  const roleCost: Record<string, number> = {};
  const roleN: Record<string, number> = {};
  let calmW = 0;
  const safetyFar = S();
  const threats = S(), spot = S(), punish = S();
  const spotByTag: Record<string, Sample[]> = {};
  const mate1 = S(), mate2 = S(), mate3 = S();
  const depth1 = S(), depth3 = S(), depth5 = S();
  const forcing = S(), quiet = S();
  const notRushed = S(), fastAll = S(), fsMid = S(), fsSlow = S();
  const kingOwn = S(); let backRank = 0;
  const castling = S();
  const converting = S(); let blown = 0;
  const defending = S(), firstMistake = S();
  const timeTrouble = S(), reachedPanic = S(), notFlagged = S();
  const pace10 = S(), pace20 = S(), pace30 = S();
  const tookTime = S(), shortClean = S(), normalClean = S();
  const tilt = S(), tiltOther = S(), longSit = S(), shortSit = S();
  const accuracy = S();
  const bouncedBack = S();
  const vsEqual = S(), vsStronger = S(), vsWeaker = S(), asWhite = S(), asBlack = S();

  // headline (hAccW: the weight of the games with a countable move, the only ones in the accuracy average)
  let hw = 0, hAcc = 0, hAccW = 0, hInacc = 0, hMist = 0, hBlund = 0, hMiss = 0, hLoss = 0;
  const unpunished = S();

  let prevEnd: number | undefined;
  let prevLoss = false;
  let sittingIndex = 0;

  for (const g of games) {
    const a = analyses[g.id];
    const w = W.get(g.id) ?? 1;
    const wc = WC.get(g.id) ?? 1;
    const sum = a.summary;
    const counted = countedMoves(a);
    const calm = counted.filter((m) => m.clockState !== 'panic');
    const ledgerByPly = new Map(a.ledger.map((e) => [e.ply, e]));
    const moveByPly = new Map(a.moves.map((m) => [m.ply, m]));
    const calmPlies = new Set(calm.map((m) => m.ply));

    // headline
    hw += w;
    // a game where no move of the player has a usable score is saved with accuracy 0: it has no accuracy to add
    const scored = accuracySums(a.moves, 'player').weights > 0;
    if (scored) { hAccW += w; hAcc += w * sum.accuracy; }
    // a book move is shown as "Book" on the game report and counted there as nothing else: the same here
    const sorted = book ? [...a.moves].sort((x, y) => x.ply - y.ply) : [];
    const inBook = book ? followBook(book, sorted.map((m) => m.fenAfter)) : [];
    const bookPlies = new Set(sorted.filter((_, i) => inBook[i]?.book).map((m) => m.ply));
    for (const m of a.moves) {
      if (!m.isPlayer || bookPlies.has(m.ply)) continue;
      if (m.label === 'inaccuracy') hInacc += w;
      else if (m.label === 'mistake') hMist += w;
      else if (m.label === 'blunder') hBlund += w;
      else if (m.label === 'miss') hMiss += w;
    }
    for (const e of a.ledger) {
      hLoss += w * e.cost;
      if (e.cost >= MISTAKE_LOSS) unpunished.push({ w, x: b(!!e.unpunished) });
    }

    // phases
    if (sum.winAtMove12 !== undefined) openRes.push({ w, x: sum.winAtMove12 });
    // accuracy of each phase, pooled over moves: every move counts once (a one-move endgame does not weigh as much
    // as a twenty-move one), with the same move weights as one game's accuracy (core/win.ts accuracySums)
    for (const ph of ['opening', 'middlegame', 'endgame'] as const) {
      const t = accuracySums(a.moves, 'player', ph);
      if (t.weights > 0) {
        phaseAcc[ph].push({ w: w * t.weights, x: t.sum / t.weights });
        phaseMoves[ph] += t.moves;
      }
    }
    for (const m of calm) {
      if (m.phase === 'middlegame') mgClean.push({ w, x: b(m.loss < MISTAKE_LOSS) });
      if (m.phase === 'endgame') egClean.push({ w, x: b(m.loss < MISTAKE_LOSS) });
    }
    const castledEarly = sum.castledByMove !== undefined && sum.castledByMove <= 12;
    habits.push({ w, x: b(sum.developedBy10 >= 3 && castledEarly) });
    hDev.push({ w, x: b(sum.developedBy10 >= 3) });
    hCastle.push({ w, x: b(castledEarly) });
    hQueen.push({ w, x: b(sum.earlyQueenMoves <= 1) });
    hTwice.push({ w, x: b(sum.samePieceTwice === 0) });
    if (sum.endgameReached && sum.endgameEntryWin !== undefined) {
      if (sum.endgameEntryWin >= 60) egRes.push({ w, x: b(g.result === 'win') });
      if (sum.endgameEntryWin <= 40) egResLow.push({ w, x: b(g.result !== 'loss') });
    }
    if (sum.reachedWinning || sum.stalemateWhileWinning) stalemateFree.push({ w, x: b(!sum.stalemateWhileWinning) });

    // tactics: safety
    for (const m of calm) {
      const e = ledgerByPly.get(m.ply);
      const bad = !!e && e.cost >= MISTAKE_LOSS && SAFETY_CAUSES.includes(e.cause);
      safety.push({ w, x: b(!bad) });
      for (const c of SAFETY_CAUSES) {
        (safetyByCause[c] ??= []).push({ w, x: bad && e!.cause === c ? 100 : 0 });
      }
      calmW += w;
      if (bad && e!.punisherRole) {
        roleCost[e!.punisherRole] = (roleCost[e!.punisherRole] ?? 0) + w;
        roleN[e!.punisherRole] = (roleN[e!.punisherRole] ?? 0) + 1;
      }
      safetyFar.push({ w, x: bad && (e!.punisherDistance ?? 0) >= 4 ? 100 : 0 });
      if (bad) {
        if (e!.depthPlies !== undefined) {
          depth1.push({ w, x: b(e!.depthPlies <= 1) });
          depth3.push({ w, x: b(e!.depthPlies >= 2 && e!.depthPlies <= 4) });
          depth5.push({ w, x: b(e!.depthPlies >= 5) });
        }
      }
    }

    for (const t of a.threats) {
      if (t.clockState === 'panic') continue;
      threats.push({ w, x: b(t.handled) });
    }
    for (const c of a.chances) {
      if (c.clockState === 'panic') continue;
      if (c.kind === 'winning_shot') {
        spot.push({ w, x: b(c.found) });
        for (const tag of c.tags) (spotByTag[tag] ??= []).push({ w, x: b(c.found) });
      } else {
        punish.push({ w, x: b(c.found) });
      }
    }
    const mc = sum.mateChances;
    const pushMate = (arr: Sample[], [found, total]: [number, number]) => {
      for (let i = 0; i < total; i++) arr.push({ w, x: b(i < found) });
    };
    pushMate(mate1, mc.in1); pushMate(mate2, mc.in2); pushMate(mate3, mc.in3);

    for (const m of calm) {
      if (m.bestIsForcing === undefined) continue;
      const ok = b((m.bestUci !== undefined && m.uci === m.bestUci) || m.loss < 2);
      (m.bestIsForcing ? forcing : quiet).push({ w, x: ok });
    }
    for (const m of calm) {
      if (m.loss < MISTAKE_LOSS || m.timeSpent === undefined) continue;
      notRushed.push({ w, x: b(m.timeSpent >= SPEED_BANDS.fast) });
      fastAll.push({ w, x: b(m.timeSpent < SPEED_BANDS.fast) });
      fsMid.push({ w, x: b(m.timeSpent >= SPEED_BANDS.fast && m.timeSpent <= SPEED_BANDS.slow) });
      fsSlow.push({ w, x: b(m.timeSpent > SPEED_BANDS.slow) });
    }

    // king
    const mateEvents = a.ledger.filter((e) => e.cause === 'allowed_mate');
    kingOwn.push({ w, x: b(mateEvents.length === 0) });
    backRank += mateEvents.filter((e) => e.tags.includes('back_rank_mate')).length;
    castling.push({ w, x: b(castledEarly) });

    // advantage
    if (sum.reachedWinning) converting.push({ w, x: b(g.result === 'win') });
    if (sum.maxWin >= 90 && g.result !== 'win') blown++;
    if (sum.reachedLosing) defending.push({ w, x: b(g.result !== 'loss') });
    if (sum.firstBigMistakeBy) firstMistake.push({ w, x: b(sum.firstBigMistakeBy === 'opponent') });

    // clock
    if (hasClock(a)) {
      timeTrouble.push({ w: wc, x: b(!sum.lowClock) });
      reachedPanic.push({ w: wc, x: b(sum.panicClock) });
      const baseS = g.baseSeconds > 0 ? g.baseSeconds : undefined;
      if (baseS) {
        if (sum.clockAtMove.m10 !== undefined) pace10.push({ w: wc, x: (100 * sum.clockAtMove.m10) / baseS });
        if (sum.clockAtMove.m20 !== undefined) pace20.push({ w: wc, x: (100 * sum.clockAtMove.m20) / baseS });
        if (sum.clockAtMove.m30 !== undefined) pace30.push({ w: wc, x: (100 * sum.clockAtMove.m30) / baseS });
      }
      const keyPlies = new Set<number>();
      for (const c of a.chances) keyPlies.add(c.ply);
      for (const t of a.threats) keyPlies.add(t.ply);
      for (const m of counted) if (m.loss >= MISTAKE_LOSS) keyPlies.add(m.ply);
      for (const p of keyPlies) {
        const ts = moveByPly.get(p)?.timeSpent;
        if (ts !== undefined) tookTime.push({ w: wc, x: b(ts >= SPEED_BANDS.fast) });
      }
      for (const m of counted) {
        const x = b(m.loss < MISTAKE_LOSS);
        if (m.clockState === 'low' || m.clockState === 'panic') shortClean.push({ w: wc, x });
        else if (m.clockState === 'normal') normalClean.push({ w: wc, x });
      }
    }
    if (g.result === 'loss') notFlagged.push({ w: wc, x: b(g.termination !== 'timeout') });

    // mindset
    const start = estStart(g);
    const near = prevEnd !== undefined && start - prevEnd <= SESSION_GAP_MS;
    sittingIndex = near ? sittingIndex + 1 : 1;
    (near && prevLoss ? tilt : tiltOther).push({ w, x: score(g) });
    (sittingIndex >= 4 ? longSit : shortSit).push({ w, x: score(g) });
    prevEnd = g.playedAt;
    prevLoss = g.result === 'loss';

    if (scored) accuracy.push({ w, x: sum.accuracy });
    for (const e of a.ledger) {
      if (e.cost < MISTAKE_LOSS || !calmPlies.has(e.ply)) continue;
      bouncedBack.push({ w, x: b(!e.followedByAnother) });
    }
    if (g.playerRating !== undefined && g.opponentRating !== undefined) {
      const diff = g.opponentRating - g.playerRating;
      if (diff >= 100) vsStronger.push({ w, x: score(g) });
      else if (diff <= -100) vsWeaker.push({ w, x: score(g) });
      else vsEqual.push({ w, x: score(g) });
    }
    (g.playerColor === 'white' ? asWhite : asBlack).push({ w, x: score(g) });
  }

  // ---------- assemble ----------
  // the player's usual first move as White, over their last 50 games (a steady start is the plan: one way to start as White)
  const firstMoves = new Map<string, number>();
  let whiteGames = 0;
  for (const g of games.slice(-50)) {
    const first = g.playerColor === 'white' ? analyses[g.id].moves[0]?.san : undefined;
    if (!first) continue;
    whiteGames++;
    firstMoves.set(first, (firstMoves.get(first) ?? 0) + 1);
  }
  const usual = [...firstMoves.entries()].sort((x, y) => y[1] - x[1])[0];
  // a steady game: within 10 accuracy points of the player's usual game
  const usualAccuracy = weightedMean(accuracy);
  const steady: Sample[] = usualAccuracy === null ? [] : accuracy.map((s) => ({ w: s.w, x: b(Math.abs(s.x - usualAccuracy) <= 10) }));

  const allMates = [...mate1, ...mate2, ...mate3];
  const sub = (id: string, unit: ScoreUnit, hib: boolean, value: number | null, n: number, bd?: Bd[]) =>
    base({ id, unit, higherIsBetter: hib }, value, n, bd);

  const umbrellas: Umbrella[] = [
    {
      id: 'phases', name: UMBRELLA_NAMES.phases, skills: [
        meanSkill('opening_result', 'points', true, openRes),
        phaseAccuracySkill('opening_accuracy', phaseAcc.opening, phaseMoves.opening),
        pctSkill('opening_habits', true, habits, keep([
          bdPct('Brought out 3 or more knights and bishops by move 10', hDev),
          bdPct('Castled by move 12', hCastle),
          bdPct('Moved the queen at most once early', hQueen),
          bdPct('Did not move the same piece twice early', hTwice),
        ])),
        sub('first_move_white', 'percent', true, usual && whiteGames ? (100 * usual[1]) / whiteGames : null, whiteGames,
          usual ? [{ label: `Your usual first move: ${usual[0]}`, value: usual[1], unit: 'count', n: whiteGames }] : undefined),
        phaseAccuracySkill('middlegame_accuracy', phaseAcc.middlegame, phaseMoves.middlegame),
        pctSkill('middlegame_clean', true, mgClean),
        phaseAccuracySkill('endgame_accuracy', phaseAcc.endgame, phaseMoves.endgame),
        pctSkill('endgame_clean', true, egClean),
        pctSkill('endgame_results', true, egRes, keep([
          bdPct('Not lost after reaching the endgame behind', egResLow),
        ])),
        pctSkill('stalemate_free', true, stalemateFree),
      ],
    },
    {
      id: 'tactics', name: UMBRELLA_NAMES.tactics, skills: [
        pctSkill('safety', true, safety, keep([
          bdMean('Let yourself get checkmated (per 100 moves)', 'per100moves', safetyByCause.allowed_mate ?? []),
          bdMean('Left a piece unprotected (per 100 moves)', 'per100moves', safetyByCause.hung_piece ?? []),
          bdMean('Walked into a trick (per 100 moves)', 'per100moves', safetyByCause.walked_into_tactic ?? []),
          bdMean('Missed their threat (per 100 moves)', 'per100moves', safetyByCause.missed_threat ?? []),
          ...Object.keys(roleCost).map((role): Bd => ({
            label: `Punished by a ${role} (per 100 moves)`, value: (100 * roleCost[role]) / calmW, unit: 'per100moves', n: roleN[role],
          })),
          bdMean('Punished by a piece from far away (per 100 moves)', 'per100moves', safetyFar),
          bdPct('Of these mistakes: lost something at once', depth1),
          bdPct('Of these mistakes: lost it within 3 moves', depth3),
          bdPct('Of these mistakes: lost it 5 or more moves later', depth5),
        ])),
        pctSkill('threat_awareness', true, threats),
        pctSkill('spotting_chances', true, spot, keep(
          Object.entries(spotByTag).map(([tag, s]) => bdPct(TAG_NAMES[tag as keyof typeof TAG_NAMES] ?? tag, s)),
        )),
        pctSkill('punishing_mistakes', true, punish),
        pctSkill('checkmating', true, allMates, keep([
          bdPct('Checkmate in 1', mate1), bdPct('Checkmate in 2', mate2), bdPct('Checkmate in 3', mate3),
        ])),
        pctSkill('forcing_scan', true, forcing, keep([
          bdPct('Best move gave check or took something', forcing), bdPct('Best move did neither', quiet),
        ])),
        pctSkill('not_rushed', true, notRushed, keep([
          bdPct('Under 3 seconds', fastAll), bdPct('3 to 10 seconds', fsMid), bdPct('Over 10 seconds', fsSlow),
        ])),
      ],
    },
    {
      id: 'king', name: UMBRELLA_NAMES.king, skills: [
        pctSkill('king_own', true, kingOwn, [{ label: 'Back-rank checkmates allowed', value: backRank, unit: 'count', n: games.length }]),
        pctSkill('castling', true, castling),
      ],
    },
    {
      id: 'advantage', name: UMBRELLA_NAMES.advantage, skills: [
        pctSkill('converting', true, converting, [{ label: 'Big wins thrown away', value: blown, unit: 'count', n: games.length }]),
        pctSkill('defending', true, defending),
        pctSkill('first_mistake', true, firstMistake),
      ],
    },
    {
      id: 'clock', name: UMBRELLA_NAMES.clock, skills: [
        pctSkill('time_trouble', true, timeTrouble, keep([bdPct('Games where the clock got very, very low', reachedPanic)])),
        pctSkill('not_flagged', true, notFlagged),
        meanSkill('pace', 'percent', true, pace20, keep([
          bdMean('Move 10', 'percent', pace10), bdMean('Move 20', 'percent', pace20), bdMean('Move 30', 'percent', pace30),
        ])),
        pctSkill('took_time', true, tookTime),
        pctSkill('short_time_clean', true, shortClean, keep([bdPct('With normal time', normalClean)])),
      ],
    },
    {
      id: 'mindset', name: UMBRELLA_NAMES.mindset, skills: [
        pctSkill('tilt', true, tilt, keep([bdPct('Other games', tiltOther)])),
        pctSkill('session_length', true, longSit, keep([bdPct('Games 1 to 3 of a sitting', shortSit)])),
        pctSkill('steady_play', true, steady, usualAccuracy === null ? undefined : [
          { label: 'Your usual game accuracy', value: usualAccuracy, unit: 'percent', n: accuracy.length },
        ]),
        pctSkill('after_mistake', true, bouncedBack),
        pctSkill('vs_strength', true, vsEqual, keep([
          bdPct('Against players 100+ points stronger', vsStronger),
          bdPct('Against players 100+ points weaker', vsWeaker),
          bdPct('As White', asWhite), bdPct('As Black', asBlack),
        ])),
      ],
    },
  ];

  const headline: Headline = {
    games: games.length,
    accuracy: hAccW > 0 ? hAcc / hAccW : null,
    mistakesPerGame: {
      inaccuracy: hw > 0 ? hInacc / hw : 0,
      mistake: hw > 0 ? hMist / hw : 0,
      blunder: hw > 0 ? hBlund / hw : 0,
      miss: hw > 0 ? hMiss / hw : 0,
    },
    lossPerGame: hw > 0 ? hLoss / hw : 0,
    unpunishedShare: unpunished.length ? (weightedMean(unpunished) as number) * 100 : null,
  };

  return { speed: opts.speed, gamesUsed: games.length, headline, umbrellas };
}

/** Every skill in a matrix, flat. */
export function allSkills(m: Matrix): SkillScore[] {
  return m.umbrellas.flatMap((u) => u.skills);
}
