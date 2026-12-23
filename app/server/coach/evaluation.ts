// The numbers of the Progress page as facts for the coach: for his questions about them ("am I better in blitz?") and for
// "Tell me more" under the explanation of his evaluation. They come from the reports the page is drawn from (src/eval/parts.ts,
// lossReport.ts, road.ts, training.ts) and in its own sentences, so the coach and the page never disagree.
import type Anthropic from '@anthropic-ai/sdk';
import type { ProfileSpeed, Settings, SpotId, VisionAttempt } from '../../src/contracts/types';
import { GOAL_SPEEDS, goalsOf } from '../../src/eval/goal';
import { LOSS_MIN, lossHeadline, lossReport, monthsBack, type LossReport } from '../../src/eval/lossReport';
import { KIND_HELP, LOSS_NAME } from '../../src/eval/lossWords';
import { computeMatrix } from '../../src/eval/matrix';
import { monthSummary } from '../../src/eval/monthly';
import { myParts, partsReport, type Cost, type PartOfGame, type PartsReport } from '../../src/eval/parts';
import { averageGame, changeLine, habitFor, monthWord, numberLine, share, whatItDid, workingLine } from '../../src/eval/partWords';
import { arrivalLine, needWords, paceLine, roadFor, type Road } from '../../src/eval/road';
import { focusGames, recentSpots, spotCoachLabel, spotsWaiting } from '../../src/eval/spots';
import { trainedKinds, trainedName, trainingEffects } from '../../src/eval/training';
import { peersMatrix, withVerdicts } from '../../src/eval/verdict';
import type { RushRun } from '../../src/rush/types';
import type { TrainerAnswer } from '../../src/trainer/types';
import { dayOf, type Saved } from './findGames';
import { findMistakes } from './findMistakes';
import { stillCounting } from './toolKit';

export const EVALUATION_SPEEDS = ['all', 'blitz', 'rapid'] as const satisfies readonly ProfileSpeed[];

export const GET_EVALUATION: Anthropic.Beta.BetaTool = {
  name: 'get_evaluation',
  description: 'The Progress page in numbers, for blitz and rapid together or for one of them alone: why the player loses, the kinds of mistake that cost most and what they did, what they do better and worse than the players they face, what changed in the latest month, where their rating goes, and whether their training works. For "am I better in blitz or in rapid?", "am I getting better?", "is my training working?".',
  input_schema: {
    type: 'object',
    properties: { speed: { type: 'string', enum: [...EVALUATION_SPEEDS], description: 'all: blitz and rapid together, as the page shows it.' } },
    additionalProperties: false,
  },
};

/** What he trained, beside his games. */
export interface Trained { settings: Partial<Settings>; runs: RushRun[]; answers: TrainerAnswer[]; looks: VisionAttempt[] }

const LOST_MONTHS = 3;
const pct = (v: number) => `${Math.round(v)}%`;
const lostSince = (now: number) => monthsBack(now, LOST_MONTHS);
const gamesOf = (speed: ProfileSpeed) => (speed === 'all' ? 'blitz and rapid games together' : `${speed} games`);

/** The report the page is drawn from. The page itself shows both speeds together. */
function partsOf({ games, analyses, book, now }: Saved, speed: ProfileSpeed, lost: LossReport): PartsReport {
  if (speed === 'all') return myParts(games, analyses, now, book);
  const peers = peersMatrix(games, analyses, speed, book).matrix;
  return partsReport({
    peers, lost, mine: withVerdicts(computeMatrix(games, analyses, { speed, book }), peers), spots: recentSpots(games, analyses, { speed }),
    months: { [speed]: monthSummary(games, analyses, speed as 'blitz' | 'rapid', now, book) },
  });
}

function whyHeLoses(r: LossReport) {
  const n = r.lost.length;
  if (!n) return {};
  const some = { counted: `the ${n} lost game${n === 1 ? '' : 's'} of the last ${LOST_MONTHS} months`, in_one_sentence: lossHeadline(r) };
  if (n < LOSS_MIN) return { why_he_loses: some };
  const [opening, middle, end] = r.phases.map((p) => p.n);
  return {
    why_he_loses: {
      ...some,
      reasons: r.groups.filter((g) => g.games.length).map((g) => `${LOSS_NAME[g.how]}: ${g.games.length} (${pct(g.share)})`),
      ...(r.decided.length ? {
        when_one_move_decided_it: r.kinds.map((k) => `${KIND_HELP[k.kind]} ${k.n} (${pct(k.share)})`),
        that_move_was_played_in: `the opening ${opening}, the middle game ${middle}, the endgame ${end}`,
      } : {}),
      ...(r.gaveUp.length ? { games_given_up_that_were_not_lost: r.gaveUp.length } : {}),
    },
  };
}

function costOut(c: Cost, recent: number) {
  return {
    kind: c.leak.spot, name: spotCoachLabel(c.leak.spot), what_it_did: whatItDid(c, recent),
    how_often: `${c.leak.n} time${c.leak.n === 1 ? '' : 's'} in the latest ${recent} games. That is ${share(c)} of all the winning chance his mistakes gave away.`,
    the_question_that_catches_it: habitFor(c.leak.spot),
    ...(c.changes.length ? { changes: c.changes.map(changeLine) } : {}),
  };
}

/** A part of his game: the number of its row, the others that say something, and the mistakes that belong to it. */
function partOut(p: PartOfGame) {
  return {
    part: p.name, number: numberLine(p.main),
    ...(p.more.some((n) => n.state === 'well' || n.state === 'work') ? { also: p.more.filter((n) => n.state === 'well' || n.state === 'work').map((n) => `${n.state === 'well' ? 'Better' : 'Behind'}: ${numberLine(n)}`) } : {}),
    ...(p.mistakes.length ? { mistakes: p.mistakes.map((c) => `${spotCoachLabel(c.leak.spot)}: ${c.leak.n}`) } : {}),
    ...(p.changes.length ? { changes: p.changes.map(changeLine) } : {}),
  };
}

function roadOut(r: Road) {
  const arrival = arrivalLine(r, r.now);
  return {
    speed: r.speed, now: r.current!, pace: paceLine(r),
    ...(r.goal ? {
      goal: { rating: r.goal.rating, by: dayOf(r.goal.date), ...(r.fc.enough && r.fc.neededPerMonth > 0 && r.goal.date > r.now ? { needs: needWords(r.fc.neededPerMonth) } : {}) },
    } : {}),
    ...(arrival ? { arrival } : {}),
  };
}

export function evaluationOf(d: Saved & Trained, speed: ProfileSpeed) {
  const { games, analyses, now } = d;
  const lost = lossReport(games, analyses, { speed, from: lostSince(now) });
  const parts = partsOf(d, speed, lost);
  const recent = focusGames(games, analyses, speed);
  const waiting = spotsWaiting(games, analyses);
  const goals = goalsOf(d.settings);
  const roads = GOAL_SPEEDS.filter((s) => speed === 'all' || s === speed).map((s) => roadFor(games, goals, s, now)).filter((r) => r.current !== null);
  const kinds = trainedKinds(d.runs, d.answers, d.looks);
  const effects = (['rapid', 'blitz'] as const).filter((s) => speed === 'all' || s === speed)
    .flatMap((s) => trainingEffects(games, analyses, kinds, s)).map((e) => ({ name: trainedName(e.trained.id), verdict: e.verdict }));
  const of = (state: PartOfGame['state']) => [...parts.well, ...parts.rest].filter((p) => p.state === state);
  const months = (['rapid', 'blitz'] as const).flatMap((s) => {
    const m = parts.months[s];
    if (!m) return [];
    const changes = parts.changes.filter((c) => c.speed === s).map(changeLine);
    return [`${s}, ${monthWord(m.month)} against the ${m.baseMonths === 1 ? 'month' : `${m.baseMonths} months`} before: ${changes.join(' ') || 'nothing changed more than luck can change it.'}`];
  });
  return {
    about: `his ${gamesOf(speed)}`,
    note: 'In the sentences "you" is the player and "they" are the players he faced, in the same games. A gap or a change is only named when it is bigger than luck can make it. A likely range holds 8 times in 10.',
    games_analysed: parts.games,
    ...stillCounting(waiting),
    ...(parts.games ? { average_game: averageGame(parts.whole) } : {}),
    ...whyHeLoses(lost),
    costliest_mistakes: parts.costs.map((c) => costOut(c, recent)),
    compared_with_the_players_he_faces: parts.compared,
    does_well: of('well').map(partOut), needs_work: of('work').map(partOut),
    like_the_players_he_faces: of('same').map((p) => `${p.name}. ${numberLine(p.main)}`),
    [parts.compared ? 'too_few_games_to_say' : 'not_compared_yet']: of('unknown').map((p) => p.name),
    ...(months.length ? { the_latest_month: months } : {}),
    rating: roads.map(roadOut),
    ...(kinds.length ? { is_his_training_working: { in_one_sentence: workingLine(effects), trained: kinds.slice(0, 5).map((k) => trainedName(k.id)) } } : {}),
  };
}

/** The costliest kind of mistake with a pattern to see, as "What costs you most" names it. */
const costliest = ({ games, analyses }: Saved, speed: ProfileSpeed): SpotId | undefined => recentSpots(games, analyses, { speed, named: true, limit: 1 })[0]?.spot;

const EXAMPLES = 2;
/** Two moments from his own games that show it: the lost games it decided, the newest first; else where it cost him most. */
export function exampleGames(d: Saved, speed: ProfileSpeed) {
  const kind = costliest(d, speed);
  if (!kind) return [];
  const find = (more: Record<string, unknown>) => findMistakes(d, { kind, limit: EXAMPLES, ...(speed === 'all' ? {} : { speed }), ...more }).mistakes;
  const decided = find({ decided_the_game: true });
  return decided.length ? decided : find({ order: 'costliest' });
}
