// The Progress page in the player file: where their rating goes, why they lose, the mission, the week, how good each part of
// their game is, and their openings. Every number comes from the function the page itself uses (src/eval), and what stands in
// quotes is the page's own sentence, so the coach and the page never disagree. Nothing in here that the page does not show.
import type { Mission, Settings } from '../../../src/contracts/types';
import { GOAL_SPEEDS, goalsOf } from '../../../src/eval/goal';
import type { Forecast } from '../../../src/eval/forecast';
import { LOSS_MIN, lossHeadline, lossReport, monthsBack, type LossReport } from '../../../src/eval/lossReport';
import { KIND_NAME, LOSS_HELP, LOSS_TAG } from '../../../src/eval/lossWords';
import { MISSION_HABIT, missionGoal, missionName, missionNumber, missionReason, missionResults, running, soFar, type MissionResult } from '../../../src/eval/mission';
import { cellText } from '../../../src/eval/monthWords';
import { openingHeadline, openingReport, openingWords } from '../../../src/eval/openingReport';
import { openingsTable } from '../../../src/eval/openings';
import { averageGame, changeLine, lower, monthWord, nothingWell, numberLine, share, whatItDid } from '../../../src/eval/partWords';
import { myParts, type PartNumber, type PartOfGame, type PartsReport } from '../../../src/eval/parts';
import { arrivalLine, needWords, paceLine, roadFor, type Road } from '../../../src/eval/road';
import { SPOTS, focusGames, spotCoachLabel } from '../../../src/eval/spots';
import { weekReview, weekSpan, type WeekMoment, type WeekSpeed } from '../../../src/eval/week';
import { stepIn, type Saved } from '../findGames';
import { MODE_NAME, dayText, some, type FilePart } from './parts';

export interface ProgressSaved extends Saved {
  settings: Partial<Settings>;
  /** The missions saved by "This week". */
  missions: Mission[];
}

const LOST_MONTHS = 3;
const pct = (v: number | null): string => (v === null ? '–' : `${Math.round(v)}%`);

// ---------- the player, and the road to each goal ----------

/** The one word beside a goal on the Overview. */
export const GOAL_WORD: Record<Forecast['verdict'], string> = {
  there: 'Reached', fast_enough: 'On the way', too_slow: 'Behind', open: 'Too early to say', unknown: 'Too early to say',
};

/** One mode as "Where am I going?" shows it. A mode without a goal and with too few games has only its rating. */
function roadLine(r: Road): string {
  const words = [`${MODE_NAME[r.speed]}: ${r.current} now.`];
  if (r.goal || r.fc.enough) words.push(paceLine(r, 'they'));
  if (r.goal) {
    const { verdict, neededPerMonth } = r.fc;
    if (r.goal.date > r.now || verdict === 'there') {
      if (neededPerMonth > 0) words.push(`The goal needs ${needWords(neededPerMonth)}.`);
      words.push(`Their page says: ${GOAL_WORD[verdict]}.`);
    }
    const arrival = verdict === 'there' ? null : arrivalLine(r, r.now, 'they');
    if (arrival) words.push(arrival);
  }
  return words.join(' ');
}

export function playerPart({ games, analyses, settings, now }: ProgressSaved): FilePart {
  const goals = goalsOf(settings);
  const roads = GOAL_SPEEDS.map((speed) => roadFor(games, goals, speed, now));
  const set = roads.filter((r) => r.goal);
  const at = new Date(now);
  return {
    title: 'The player',
    lines: [
      `Read on ${at.toLocaleDateString('en-GB', { weekday: 'long' })}, ${dayText(now)}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`,
      `chess.com name: ${settings.username || games[0]?.playerName || 'unknown'}. ${some(games.length, 'game')} saved, ${Object.keys(analyses).length.toLocaleString('en-US')} analysed by the engine.`,
      set.length
        ? `The player's goals: ${set.map((r) => `${r.speed} ${r.goal!.rating} by ${dayText(r.goal!.date)}`).join('; ')}.`
        : 'The player has not set a rating goal.',
      ...roads.filter((r) => r.current !== null).map(roadLine),
    ],
  };
}

// ---------- why they lose ----------

const PHASE_NAME = { opening: 'the opening', middlegame: 'the middle game', endgame: 'the endgame' } as const;

/** "Why do I lose?": the numbers of the last three months, and the page's own sentence. */
export function lossPart({ games, analyses, now }: ProgressSaved): FilePart {
  const from = monthsBack(now, LOST_MONTHS);
  const all = lossReport(games, analyses, { speed: 'all', from });
  const n = all.lost.length;
  const title = `Why the player loses (the ${n} lost blitz and rapid game${n === 1 ? '' : 's'} of the last ${LOST_MONTHS} months)`;
  if (!n) return { title, lines: [] };
  const out = [`Their Progress page says: "${lossHeadline(all)}"`];
  if (n < LOSS_MIN) return { title, lines: out };

  const part = (v: number) => ` (${Math.round(v)}%)`;
  const reasons = (r: LossReport, shares: boolean) =>
    r.groups.filter((g) => g.games.length).map((g) => `${LOSS_TAG[g.how].toLowerCase()} ${g.games.length}${shares ? part(g.share) : ''}`).join(', ');
  out.push(`Every lost game has one reason: ${reasons(all, true)}.`);
  for (const speed of ['rapid', 'blitz'] as const) {
    const r = lossReport(games, analyses, { speed, from });
    if (r.lost.length) out.push(`${MODE_NAME[speed]}, ${r.lost.length} lost: ${reasons(r, false)}.`);
  }
  out.push(`What the reasons mean, in the words of the page: ${all.groups.filter((g) => g.games.length).map((g) => `${LOSS_TAG[g.how].toLowerCase()}: "${LOSS_HELP[g.how]}"`).join(' ')}`);
  if (all.decided.length) {
    const phases = all.phases.filter((p) => p.n).map((p) => `${PHASE_NAME[p.phase]} ${p.n}`).join(', ');
    out.push(`The move that decided it (${some(all.decided.length, 'game')}): ${all.kinds.map((k) => `${KIND_NAME[k.kind].toLowerCase()} ${k.n}${part(k.share)}`).join(', ')}. Played in: ${phases}.`);
  }
  const quit = all.gaveUp.length;
  if (quit) out.push(`They gave up ${quit} game${quit === 1 ? ' that was' : 's that were'} not lost.`);
  return { title, lines: out };
}

// ---------- the mission of "This week" ----------

const STATE: Record<MissionResult['state'], string> = {
  none: 'no games', few: 'too few games to say', on: 'on track', off: 'not there yet', met: 'met', missed: 'not met',
};
const span = (m: Mission) => `${dayText(m.from)} to ${dayText(m.to - 1)}`;

/** The mission that runs, and the one before it. One the player has not seen yet is not made up here. */
export function missionPart({ games, analyses, missions, now }: ProgressSaved): FilePart {
  const m = running(missions, now);
  const last = missions.filter((x) => x.to <= now).sort((a, b) => b.to - a.to)[0];
  const lines: string[] = [];
  if (m) {
    lines.push(`${missionName(m.kind)}. Their page says: "${missionReason(m, games, analyses, now)} ${MISSION_HABIT[m.kind]}"`);
    for (const r of missionResults(m, games, analyses, now)) {
      lines.push(`${MODE_NAME[r.speed]}: ${missionGoal(m.kind, r.target)}, usually ${missionNumber(m.kind, r.usual)}. ${r.games ? `So far ${soFar(m.kind, r)}: ${STATE[r.state]}.` : 'No games yet.'}`);
    }
  }
  if (last) {
    const went = missionResults(last, games, analyses, now).map((r) => `${MODE_NAME[r.speed]}: ${missionGoal(last.kind, r.target)}${r.games ? `, ${soFar(last.kind, r)}` : ''}: ${STATE[r.state]}.`);
    lines.push(`The one before (${span(last)}): ${missionName(last.kind)}. ${went.join(' ')}`);
  }
  return { title: `The player's mission${m ? ` (${span(m)})` : ''}`, lines };
}

// ---------- how the week went ----------

function resultLine(s: WeekSpeed): string {
  const parts = [s.won ? `${s.won} won` : '', s.drawn ? `${s.drawn} drawn` : '', s.lost ? `${s.lost} lost` : ''].filter(Boolean).join(', ');
  const up = s.rating ? s.rating.end - s.rating.start : 0;
  const rating = !s.rating ? '' : up ? ` Rating ${s.rating.start} to ${s.rating.end}: ${up > 0 ? 'up' : 'down'} ${Math.abs(up)}.` : ` Rating still ${s.rating.end}.`;
  return `${MODE_NAME[s.speed]}, ${some(s.games, 'game')}: ${parts}.${rating}`;
}

/** What really changed against the eight weeks before; one line when nothing did, or when too few games were played to tell. */
function changedLines(speeds: WeekSpeed[]): string[] {
  const looked = speeds.filter((s) => s.changed !== null);
  if (!looked.length) return ['Too few games to compare with the weeks before.'];
  const real = looked.filter((s) => s.changed!.length);
  if (!real.length) return [`How they play${looked.length < speeds.length ? ` ${looked[0].speed}` : ''} did not clearly change against the 8 weeks before.`];
  return real.map((s) => `What really changed in ${s.speed}, against the 8 weeks before: ${s.changed!.map((x) => `${x.verdict}: ${lower(x.name)} ${cellText(x.to, x.unit)}, ${cellText(x.from, x.unit)} before`).join('; ')}.`);
}

const BEST = { brilliant: 'A brilliant move', great: 'A great move', found: 'They found the one clearly best move' } as const;
/** The number of the move, never the move itself: the coach may only name moves that a tool gave it. */
function momentLine(title: string, { game, move, kind, spot }: WeekMoment): string {
  const at = `${dayText(game.playedAt)}, ${game.speed} against ${game.opponentName}, move ${move.moveNumber} (game_id ${game.id}, ply ${stepIn(game, move.ply)})`;
  const what = kind === 'worst' ? `The winning chance went from ${pct(move.winBefore)} to ${pct(move.winAfter)}` : BEST[kind];
  return `${title}: ${at}. ${what}.${spot && SPOTS[spot].named ? ` ${spotCoachLabel(spot)}.` : ''}`;
}

export function weekPart({ games, analyses, book, now }: ProgressSaved): FilePart {
  // on a Monday morning this week says nothing yet: the page begins with the last one, and so does this
  const back = games.some((g) => g.playedAt >= weekSpan(now, 0).from && analyses[g.id]) ? 0 : 1;
  const { from, to } = weekSpan(now, back);
  const r = weekReview(games, analyses, from, to, book);
  const title = `How did their week go? (${back ? 'last week' : 'this week'}, from ${dayText(from)})`;
  if (!r.speeds.length) return { title, lines: [] };
  return {
    title,
    lines: [
      ...r.speeds.map(resultLine), ...changedLines(r.speeds),
      ...(r.best ? [momentLine('Best moment', r.best)] : []), ...(r.worst ? [momentLine('Worst moment', r.worst)] : []),
      ...(r.waiting ? [`${r.waiting} more game${r.waiting === 1 ? '' : 's'} of that week ${r.waiting === 1 ? 'is' : 'are'} not analysed yet.`] : []),
    ],
  };
}

// ---------- how good each part of their game is ----------

const report = ({ games, analyses, book, now }: ProgressSaved): PartsReport => myParts(games, analyses, now, book);
const saidOf = (p: PartOfGame): string => `${p.name}: "${numberLine(p.main)}"`;
const names = (l: PartOfGame[]): string => l.map((p) => p.name).join(', ');

/** What they do well, what needs work and what costs them most, in the words of the Overview. */
export function gamePart(d: ProgressSaved): FilePart {
  const r = report(d);
  const title = `How good is each part of their game? (${some(r.games, 'analysed blitz and rapid game')}, recent ones count more)`;
  if (!r.games) return { title: 'How good is each part of their game?', lines: ['No analysed games yet.'] };
  const of = (state: PartOfGame['state']) => [...r.well, ...r.rest].filter((p) => p.state === state);
  const well = of('well'), work = of('work'), same = of('same'), unknown = of('unknown');
  const recent = focusGames(d.games, d.analyses);
  const months = (['rapid', 'blitz'] as const).flatMap((s) => (r.months[s] ? [monthWord(r.months[s]!.month)] : []));
  return {
    title,
    lines: [
      'In what stands in quotes "you" is the player and "they" are the players they faced, in the same games. Strong and Needs work are only said where the gap is bigger than luck would make it.',
      averageGame(r.whole),
      ...(r.compared ? [] : ['The comparison with the players they face is still being worked out, so most of these words are missing for now.']),
      `Strong: ${well.length ? well.map(saidOf).join('; ') : r.compared ? `"${nothingWell(r.rest)}"` : 'nothing to say yet.'}`,
      ...(work.length ? [`Needs work: ${work.map(saidOf).join('; ')}`] : []),
      ...(r.costs.length ? ['What costs them most, by the question that would have caught it:'] : []),
      ...r.costs.map((c, i) => `${i + 1}. ${spotCoachLabel(c.leak.spot)}. ${whatItDid(c, recent)}. ${share(c)} of all they lose.${c.changes.map((x) => ` ${changeLine(x)}`).join('')}`),
      ...(same.length ? [`About like the players they face: ${names(same)}.`] : []),
      ...(unknown.length && r.compared ? [`Too few games to say: ${names(unknown)}.`] : []),
      ...(r.changes.length ? [`What really changed in the latest month: ${r.changes.map(changeLine).join(' ')}`]
        : months.length ? [`In ${months[0]} nothing changed more than luck can change it.`] : []),
    ],
  };
}

const WORD: Partial<Record<PartNumber['state'], string>> = { well: 'Strong', work: 'Needs work' };
function numberText(n: PartNumber): string {
  const beside = [n.they === null ? '' : `they ${pct(n.they)}`, n.other === null ? '' : `your other games ${pct(n.other)}`, WORD[n.state] ?? (n.few ? 'too few games' : '')].filter(Boolean);
  return `${n.what} ${pct(n.you)}${beside.length ? ` (${beside.join(', ')})` : ''}`;
}

/** The numbers behind the words: long, and a tool has them too. So they stand last. */
export function numbersPart(d: ProgressSaved): FilePart {
  const r = report(d);
  return {
    title: 'Every number of the parts of their game ("you" is the player, "they" the players they faced, in the same games)',
    lines: !r.games ? [] : [...r.well, ...r.rest].map((p) => `- ${p.name}: ${[p.main, ...p.more].map(numberText).join('; ')}.`),
  };
}

// ---------- their openings ----------

const PER_COLOR = 3;
/** "Which openings work for me?", the tab "Opening results". */
export function openingPart({ games, analyses, book }: ProgressSaved): FilePart {
  const r = openingReport(openingsTable(games, analyses, 'all', book));
  return {
    title: 'Opening results (blitz and rapid)',
    lines: !r.games ? [] : [
      `Their page says: "${openingHeadline(r)}"`,
      ...r.sides.map((s) => `With ${s.color === 'white' ? 'White' : 'Black'}: ${s.main.slice(0, PER_COLOR).map((x) =>
        `${x.family}, ${openingWords(x)}, ${pct(x.points)} of the points${x.verdict ? ` (${x.verdict === 'strong' ? 'Strong' : 'Needs work'})` : ''}`).join('; ')}.`),
    ],
  };
}
