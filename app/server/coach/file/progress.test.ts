// The Progress page in the player file: every number and sentence is the one the page shows. Made-up players only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameRecord, Goals, Mission } from '../../../src/contracts/types';
import { goalsOf } from '../../../src/eval/goal';
import { lossHeadline, lossReport, monthsBack } from '../../../src/eval/lossReport';
import { MISSION_HABIT, missionReason } from '../../../src/eval/mission';
import { openingHeadline, openingReport } from '../../../src/eval/openingReport';
import { openingsTable } from '../../../src/eval/openings';
import { myParts } from '../../../src/eval/parts';
import { averageGame, whatItDid } from '../../../src/eval/partWords';
import { needWords, paceLine, roadFor } from '../../../src/eval/road';
import { madeUpPlayer } from '../madeUp';
import { GOAL_WORD, gamePart, lossPart, missionPart, numbersPart, openingPart, playerPart, weekPart, type ProgressSaved } from './progress';

const DAY = 86_400_000;
// a Wednesday evening
const NOW = new Date(2026, 11, 23, 18).getTime();

const saved = (over: Partial<ProgressSaved> = {}): ProgressSaved => ({ games: [], analyses: {}, book: null, now: NOW, settings: { username: 'someone' }, missions: [], ...over });
const text = (p: { title: string; lines: string[] }) => [p.title, ...p.lines].join('\n');

const player = (n: number, over?: (i: number) => Partial<GameRecord>) => madeUpPlayer(NOW, n, over);

describe('the player, and where their rating goes', () => {
  const wobble = (i: number): Partial<GameRecord> => ({ playerRating: 900 - 2 * i + (i % 2 ? 6 : -6) });
  const goal = (rating: number, date = NOW + 200 * DAY) => ({ rating, start: NOW - 60 * DAY, date, from: 700 });
  const roadOf = (d: ProgressSaved) => roadFor(d.games, goalsOf(d.settings), 'rapid', NOW);
  const withGoals = (goals: Goals, n = 60) => saved({ ...player(n, wobble), settings: { username: 'someone', goals } });

  it('a goal says what the Overview says: now, the pace and three months ahead, what it needs, and one word', () => {
    const d = withGoals({ rapid: goal(1900) });
    const r = roadOf(d);
    const lines = playerPart(d).lines;
    expect(lines).toContain("The player's goals: rapid 1900 by 11 Jul 2027.");
    const rapid = lines.find((l) => l.startsWith('Rapid: '))!;
    expect(rapid.startsWith(`Rapid: ${r.current} now. ${paceLine(r, 'they')} The goal needs ${needWords(r.fc.neededPerMonth)}. Their page says: Behind.`)).toBe(true);
    expect(rapid).toMatch(/in 3 months, likely between \d+ and \d+/);
  });

  it('a goal close by, a year away, does not need "0 a month"', () => {
    const near = text(playerPart(withGoals({ rapid: goal(roadOf(withGoals({})).current! + 9, NOW + 365 * DAY) })));
    expect(near).toContain('The goal needs less than +5 a month.');
    expect(near).not.toMatch(/needs 0 a month/);
  });

  it('nothing of what the page no longer shows: stops on the way, and where a straight line would have them today', () => {
    expect(text(playerPart(withGoals({ rapid: goal(1200) })))).not.toMatch(/next stop|straight/i);
  });

  it('the words for a goal are the ones on its badge', () => {
    const page = readFileSync(new URL('../../../src/ui/evaluation/WhereAmIGoing.tsx', import.meta.url), 'utf8');
    for (const w of Object.values(GOAL_WORD)) expect(page, w).toContain(`>${w}</Badge>`);
    expect(text(playerPart(withGoals({ rapid: goal(500) })))).toMatch(/Rapid: .* Their page says: Reached\.$/m);
  });

  it('too few games for a forecast: the page says why, and the word is "Too early to say"', () => {
    const rapid = playerPart(withGoals({ rapid: goal(1200) }, 3)).lines.find((l) => l.startsWith('Rapid: '))!;
    expect(rapid).toContain('3 rapid games in the last 8 weeks. A forecast needs about 30.');
    expect(rapid).toContain('Their page says: Too early to say.');
  });

  it('a goal whose date is over needs a new one, and gets no word', () => {
    const rapid = playerPart(withGoals({ rapid: goal(1900, NOW - DAY) })).lines.find((l) => l.startsWith('Rapid: '))!;
    expect(rapid).toContain('The date is over. Set a new one.');
    expect(rapid).not.toContain('Their page says');
  });

  it('without a goal: the pace when there are games enough for one, else only the rating', () => {
    const many = playerPart(withGoals({})).lines;
    expect(many).toContain('The player has not set a rating goal.');
    expect(many.find((l) => l.startsWith('Rapid: '))).toMatch(/^Rapid: \d+ now\. Their pace is .* likely between \d+ and \d+\.$/);
    const few = withGoals({}, 3);
    expect(playerPart(few).lines).toContain(`Rapid: ${roadOf(few).current} now.`);
  });

  it('says when it was read, and never speaks of a player without games', () => {
    expect(playerPart(saved()).lines[0]).toBe('Read on Wednesday, 23 Dec 2026, 18:00.');
    expect(text(playerPart(saved()))).not.toMatch(/NaN|undefined|null/);
  });
});

describe('why the player loses', () => {
  it('the headline and the numbers of the page', () => {
    const d = saved(player(30));
    const p = lossPart(d);
    expect(p.title).toBe('Why the player loses (the 30 lost blitz and rapid games of the last 3 months)');
    expect(p.lines[0]).toBe(`Their Progress page says: "${lossHeadline(lossReport(d.games, d.analyses, { speed: 'all', from: monthsBack(NOW, 3) }))}"`);
    expect(text(p)).toContain('one big mistake 30 (100%)');
  });
  it('nothing without a lost game', () => {
    expect(lossPart(saved()).lines).toEqual([]);
  });
});

describe('the mission', () => {
  const MONDAY = new Date(2026, 11, 21).getTime();
  const mission = (over: Partial<Mission> = {}): Mission => ({
    id: '2026-W52', from: MONDAY, to: MONDAY + 7 * DAY, kind: 'unsafe', targets: { rapid: { target: 5, usual: 5.6 } }, why: { n: 5, of: 12 }, ...over,
  });
  const over = mission({ id: '2026-W51', from: MONDAY - 7 * DAY, to: MONDAY });

  it('gives the reason with the numbers of today, as the page does, not with those of the day it began', () => {
    const d = saved({ ...player(30), missions: [mission()] });
    const p = missionPart(d);
    expect(p.title).toBe("The player's mission (21 Dec 2026 to 27 Dec 2026)");
    expect(p.lines[0]).toBe(`Fewer unsafe moves. Their page says: "${missionReason(mission(), d.games, d.analyses, NOW)} ${MISSION_HABIT.unsafe}"`);
    expect(p.lines[0]).toContain('30 of your 30 lost games');
    expect(p.lines[0]).not.toContain('5 of your 12');
    expect(p.lines[1]).toMatch(/^Rapid: at most 5 unsafe moves in 100, usually 5\.6\. So far \d+ games?, [\d.]+: (on track|not there yet|too few games to say)\.$/);
  });

  it('the one before it, and how it went', () => {
    const lines = missionPart(saved({ ...player(30), missions: [over, mission()] })).lines;
    expect(lines.at(-1)).toMatch(/^The one before \(14 Dec 2026 to 20 Dec 2026\): Fewer unsafe moves\. Rapid: at most 5 unsafe moves in 100, \d+ games, [\d.]+: (met|not met)\.$/);
    expect(missionPart(saved({ missions: [over] })).lines).toHaveLength(1);
  });

  it('one the player has not seen yet is not made up here', () => {
    expect(missionPart(saved(player(30))).lines).toEqual([]);
  });
});

describe('the week', () => {
  it('how each mode went, what that did to the rating, and the best and the worst moment', () => {
    const p = weekPart(saved(player(12)));
    // Monday 21 Dec to Wednesday evening: five games, one every half day
    expect(p.title).toBe('How did their week go? (this week, from 21 Dec 2026)');
    expect(p.lines[0]).toMatch(/^Rapid, 5 games: 5 lost\. Rating 89\d to 900: up \d+\.$/);
    expect(p.lines[1]).toBe('Too few games to compare with the weeks before.');
    expect(p.lines.find((l) => l.startsWith('Worst moment: '))).toMatch(/^Worst moment: 2\d Dec 2026, rapid against opp-\d, move 4 \(game_id g\d, ply 7\)\. The winning chance went from 60% to 20%\. Threat\? Allowing a fork \(Safe\?\)\.$/);
  });

  it('begins with last week while this one says nothing yet', () => {
    const p = weekPart(saved(player(4, (i) => ({ playedAt: NOW - (5 + i) * DAY }))));
    expect(p.title).toBe('How did their week go? (last week, from 14 Dec 2026)');
  });

  it('games that still wait for the engine are said, and a week without any is not there', () => {
    const { games, analyses } = player(3);
    delete analyses.g0;
    expect(weekPart(saved({ games, analyses })).lines.at(-1)).toBe('1 more game of that week is not analysed yet.');
    expect(weekPart(saved(player(3, (i) => ({ playedAt: NOW - (40 + i) * DAY })))).lines).toEqual([]);
  });

  it('no move is written out: the coach may only name moves the tools gave it', () => {
    expect(text(weekPart(saved(player(12))))).not.toMatch(/Nxe5|knight takes/);
  });
});

describe('how good each part of the game is', () => {
  const d = saved(player(30));
  const report = myParts(d.games, d.analyses, NOW, null);

  it('the sentence, the words and the costliest mistakes of the page', () => {
    const p = gamePart(d);
    expect(p.title).toBe('How good is each part of their game? (30 analysed blitz and rapid games, recent ones count more)');
    expect(p.lines).toContain(averageGame(report.whole));
    expect(text(p)).toMatch(/"you" is the player/);
    const c = report.costs[0];
    expect(p.lines.find((l) => l.startsWith('1. '))).toBe(`1. Threat? Allowing a fork (Safe?). ${whatItDid(c, 30)}. 100% of all they lose.`);
  });

  it('while the players they faced are still being worked out it says so, and judges only what needs no comparison', () => {
    const t = text(gamePart(d));
    expect(t).toContain('The comparison with the players they face is still being worked out');
    expect(t).toMatch(/Needs work: Avoiding the first big mistake: "In 0% of your games they make the first big mistake, not you\."/);
  });

  it('all its numbers stand in a part of their own, every part once, with the words of the page', () => {
    const p = numbersPart(d);
    expect(p.lines).toHaveLength(report.well.length + report.rest.length);
    expect(p.lines.find((l) => l.startsWith('- Seeing their threats'))).toMatch(/Their threats you stopped/);
    expect(p.lines.find((l) => l.startsWith('- Avoiding the first big mistake'))).toBe('- Avoiding the first big mistake: Games where they made the first big mistake 0% (they 100%, Needs work).');
    expect(text(p)).not.toMatch(/NaN|undefined|null/);
  });

  it('nothing before the engine has looked at a game', () => {
    const none = saved({ games: d.games });
    expect(gamePart(none).lines).toEqual(['No analysed games yet.']);
    expect(numbersPart(none).lines).toEqual([]);
  });
});

describe('opening results', () => {
  it('the headline of the page, and what they play most with each color', () => {
    const d = saved(player(12, (i) => ({ openingFamily: i % 3 ? 'Italian Game' : 'Ponziani Opening', result: i % 2 ? 'win' : 'loss' })));
    const p = openingPart(d);
    expect(p.title).toBe('Opening results (blitz and rapid)');
    expect(p.lines[0]).toBe(`Their page says: "${openingHeadline(openingReport(openingsTable(d.games, d.analyses, 'all', null)))}"`);
    expect(p.lines[1]).toBe('With White: Italian Game, 8 games: 4 won, 4 lost, 50% of the points; Ponziani Opening, 4 games: 2 won, 2 lost, 50% of the points.');
  });
  it('nothing without a game', () => {
    expect(openingPart(saved()).lines).toEqual([]);
  });
});
