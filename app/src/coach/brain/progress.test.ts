// What the coach says about his progress without any AI: every answer in full, for made-up players.
import { describe, expect, it } from 'vitest';
import type { GameRecord, GoalSpeed, Headline, Phase, SpotId } from '../../contracts/types';
import type { Trend } from '../../eval/compare';
import type { LossHow } from '../../eval/losses';
import { LOSS_MIN, type DecidedBy, type LossReport } from '../../eval/lossReport';
import type { Month, MonthSummary, MonthlySpeed } from '../../eval/monthly';
import { PARTS, type Cost, type PartChange, type PartId, type PartOfGame, type PartState, type PartsReport } from '../../eval/parts';
import { likelyAt, roadFor, type Road } from '../../eval/road';
import { addMonths } from '../../eval/forecast';
import { COUNTS } from '../../eval/names';
import { lower } from '../../eval/partWords';
import { SPOTS } from '../../eval/spots';
import { MODE_TITLE } from '../../ui/puzzles/words';
import { DAY_TITLE } from '../../ui/train/day/words';
import { answersFrom, readyAnswers, type Facts, type ReadyId } from './progress';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 12).getTime();
const HEAD: Headline = { games: 40, accuracy: 70, mistakesPerGame: { inaccuracy: 2, mistake: 2, blunder: 1, miss: 1 }, lossPerGame: 100, unpunishedShare: 30 };
const DECEMBER: Month = { id: '2026-12', from: new Date(2026, 11, 1).getTime(), to: new Date(2027, 0, 1).getTime(), games: 40, few: false };
/** The month as this computer writes it. */
const MONTH = new Date(DECEMBER.from).toLocaleDateString(undefined, { month: 'long' });

const part = (id: PartId, state: PartState, you = 60, they: number | null = 50, changes: PartChange[] = []): PartOfGame => {
  const def = PARTS.find((p) => p.id === id)!;
  return { id, name: def.name, phrase: def.phrase, state, main: { id: def.main, what: COUNTS[def.main], unit: 'percent', you, they, other: null, state, few: false }, more: [], mistakes: [], changes };
};
const cost = (spot: SpotId, decided: number, n = 40): Cost => ({ leak: { spot, info: SPOTS[spot], costPerGame: 9, share: 12, n, exampleEventIds: [] }, decided, changes: [] });
const change = (speed: MonthlySpeed, name: string, from: number, to: number, verdict: Exclude<Trend, null>, unit: 'percent' | 'perGame' = 'percent'): PartChange =>
  ({ speed, month: DECEMBER, item: { id: name, name, unit, higherIsBetter: true, from, to, verdict } });
const compared = { month: DECEMBER, baseMonths: 3, baseGames: 70 } as MonthSummary;
const parts = (o: Partial<PartsReport> = {}): PartsReport => ({
  games: 200, compared: true, well: [], rest: PARTS.map((p) => part(p.id, 'same')), costs: [cost('safe.into_take', 19)],
  whole: { you: HEAD, they: HEAD, changes: [] }, months: { rapid: compared, blitz: compared }, changes: [], ...o,
});

/** Lost games from how many there are of each reason, and what decided them. */
function lost(n: Partial<Record<LossHow, number>>, kinds: [DecidedBy, number][] = [['safe', 67], ['chance', 33]], phases: Partial<Record<Phase, number>> = { opening: 17, middlegame: 61, endgame: 22 }): LossReport {
  const total = Object.values(n).reduce((s, x) => s + x, 0);
  const games = (k: number) => Array.from({ length: k }, () => ({}) as LossReport['lost'][number]);
  return {
    lost: games(total), unread: 0, decided: games((n.slip ?? 0) + (n.blow ?? 0)), gaveUp: [],
    groups: (['slip', 'blow', 'slide', 'time'] as const).map((how) => ({ how, games: games(n[how] ?? 0), share: total ? (100 * (n[how] ?? 0)) / total : 0 })).sort((a, b) => b.share - a.share),
    kinds: kinds.map(([kind, share]) => ({ kind, n: share, share })),
    phases: (['opening', 'middlegame', 'endgame'] as const).map((phase) => ({ phase, n: phases[phase] ?? 0, share: phases[phase] ?? 0 })),
  };
}
const USUAL_LOSSES = lost({ slip: 42, blow: 32, slide: 19, time: 7 });

/** A player who climbs `perMonth` points a month and goes up and down by 8 points a game, one game a day. */
function climber(speed: GoalSpeed, to: number, perMonth: number, n = 56): GameRecord[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${speed}${i}`, source: 'chesscom', rated: true, speed, playedAt: NOW - (n - 1 - i) * DAY - 3_600_000,
    playerRating: Math.round(to - (perMonth * (n - 1 - i)) / 30 + (i % 2 === (n - 1) % 2 ? 0 : 8)),
  }) as GameRecord);
}
const road = (speed: GoalSpeed, games: GameRecord[], goal?: { rating: number; months: number }): Road =>
  roadFor(games, goal ? { [speed]: { rating: goal.rating, start: NOW - 60 * DAY, date: addMonths(NOW, goal.months), from: 800 } } : {}, speed, NOW);
const none = (speed: GoalSpeed) => road(speed, []);
const roads = (blitz: Road, rapid = none('rapid'), bullet = none('bullet')) => [rapid, blitz, bullet];
const BLITZ = climber('blitz', 902, 20);

const facts = (o: Partial<Facts> = {}): Facts => ({
  lost: USUAL_LOSSES, parts: parts(), roads: roads(road('blitz', BLITZ, { rating: 1900, months: 12 })), usual: 'blitz', effects: [], recent: 100, ...o,
});
const says = (id: ReadyId, o: Partial<Facts> = {}) => answersFrom(facts(o)).find((a) => a.id === id)!.says;
const A_BIT = `So train a little every day: ${lower(DAY_TITLE)} on the Train page work on a bit of everything.`;
const SAFE = 'Before you let go of a piece, ask: Safe? After my move, can they check, take or attack?';

describe('the ready answers', () => {
  it('there are six, in the order he is offered them, in his words', () => {
    expect(answersFrom(facts()).map((a) => [a.id, a.ask])).toEqual([
      ['all', 'Explain my evaluation'], ['lose', 'Why do I lose?'], ['work', 'What should I work on?'], ['better', 'Am I getting better?'],
      ['goal', 'Will I reach my goal?'], ['good', 'What am I good at?'],
    ]);
  });
  it('without a goal he asks where his rating goes', () => {
    expect(answersFrom(facts({ roads: roads(road('blitz', BLITZ)) })).find((a) => a.id === 'goal')!.ask).toBe('Where is my rating going?');
  });
});

describe('"Explain my evaluation"', () => {
  const FULL: Partial<Facts> = {
    parts: parts({
      well: [part('opening', 'well', 75, 69), part('first', 'well', 62, 38), part('chances', 'well', 59, 51)],
      rest: [part('clock', 'work', 68, 90), part('endgame', 'same')],
      changes: [change('rapid', 'Losses on the clock', 8, 26, 'worse')],
    }),
  };
  it('why he loses first, then the rest of the page, and one thing to do at the end', () => {
    const r = road('blitz', BLITZ), then = likelyAt(r, addMonths(NOW, 3));
    expect(says('all', FULL)).toEqual([
      '4 in 10 of your losses were games you were winning.',
      'What costs you most is moving a piece where it gets taken: it decided 19 lost games in the last 3 months.',
      'You are better than the players you face in the opening, at avoiding the first big mistake and at using their mistakes.',
      'Using your clock needs work. Your clock never got very low in 68% of your games, theirs in 90%.',
      `Worse in ${MONTH}: losses on the clock 26% in rapid, 8% before.`,
      `At this pace your blitz rating goes from 902 to about ${then.about} in 3 months. Your goal needs more: +80 a month.`,
      `So do one thing in every game. ${SAFE}`,
    ]);
  });
  it('leaves out what is not there', () => {
    expect(says('all', { parts: parts({ costs: [], months: {} }), roads: roads(none('blitz')) })).toEqual([
      '4 in 10 of your losses were games you were winning.',
      A_BIT,
    ]);
  });
  it('says plainly that nothing changed for sure', () => {
    expect(says('all')).toContain(`In ${MONTH} nothing changed more than luck can change it.`);
  });
  it('names the goal only as far as the page does', () => {
    const line = (goal?: { rating: number; months: number }) => says('all', { roads: roads(road('blitz', BLITZ, goal)) }).find((s) => /blitz rating/.test(s))!;
    expect(line()).toMatch(/^At this pace your blitz rating goes from 902 to about \d+ in 3 months\.$/);
    expect(line({ rating: 920, months: 12 })).toMatch(/That is fast enough for your goal\.$/);
    expect(line({ rating: 1020, months: 4 })).toMatch(/Whether that is enough for your goal, it is too early to say\.$/);
    expect(line({ rating: 880, months: 4 })).toBe('Your blitz rating is 902: you have reached your goal.');
  });
  it('a rating that stands still is not called a way up', () => {
    const still = roads(road('blitz', climber('blitz', 500, 0)));
    expect(says('all', { roads: still }).find((s) => /blitz rating/.test(s))).toMatch(/^At this pace your blitz rating is still about 500 in 3 months\.$/);
  });
  it('without analysed games: only what the ratings say, and what is missing', () => {
    const all = answersFrom(facts({ lost: lost({}), parts: parts({ games: 0, costs: [], months: {} }) }));
    expect(all.map((a) => a.id)).toEqual(['all', 'goal']);
    expect(all[0].says.at(-1)).toBe('To tell you why you lose, the engine has to analyse your games first.');
  });
});

describe('"Why do I lose?"', () => {
  it('the reasons, the move that decided it and when', () => {
    expect(says('lose')).toEqual([
      '4 in 10 of your losses were games you were winning.',
      'The other reasons: one big mistake (32%), many small mistakes (19%) and only the clock (7%).',
      'When one move decided a game, this came up most: your own move let them take something or mate you (67%).',
      'That move was played in the middle game 61% of the time.',
    ]);
  });
  it('too few lost games show no pattern', () => {
    const few = says('lose', { lost: lost({ slip: 2, blow: 1 }) });
    expect(few).toEqual(['3 lost games so far. That is too few to see a pattern.', `Ask me again when there are ${LOSS_MIN}.`]);
    expect(says('lose', { lost: lost({}) })[0]).toBe('No lost games in the last 3 months.');
  });
});

describe('"What should I work on?"', () => {
  const on = (spot: SpotId, decided = 5) => says('work', { parts: parts({ costs: [cost(spot, decided)] }) });
  it('one thing: what it costs, what to ask in every game, and where to train it', () => {
    expect(on('safe.into_take', 19)).toEqual([
      'The mistake that costs you most is moving a piece where it gets taken.',
      'It decided 19 lost games in the last 3 months.',
      SAFE,
      'On the Train page, Safe or not? trains exactly this.',
    ]);
  });
  it('asks the question that fits the mistake', () => {
    expect(on('threat.ignored')[2]).toBe('After each of their moves, ask: Threat? What can they do to me?');
    expect(on('threat.ignored')[3]).toMatch(/Safe or not\?/);
    expect(on('chance.fork')[2]).toBe('After each of their moves, ask: Chance? What can I do to them?');
    expect(on('chance.fork')[3]).toBe('On the Train page, My mistakes brings back the chances you missed in your own games.');
  });
  it('a kind that decided no game yet: how often it came up', () => {
    expect(on('chance.fork', 0)[1]).toBe('It came up 40 times in your latest 100 games.');
  });
  it('the clock, when most of his losses are on the clock', () => {
    expect(says('work', { lost: lost({ time: 50, slip: 30, blow: 20 }) })).toEqual([
      'Your clock. Half of your losses were on the clock, in a position that was fine.',
      'When two moves look equally good, play one of them. Keep your time for the moves that matter.',
      'On the Train page, Puzzle rush trains finding moves fast.',
    ]);
  });
  it('nothing stands out: a bit of everything', () => {
    expect(says('work', { parts: parts({ costs: [] }) })).toEqual([
      'No mistake with a pattern stands out yet.',
      A_BIT,
    ]);
  });
  it('the trainings have the names of the Train page', () => {
    expect(DAY_TITLE).toBe("Today's 30 minutes");
    for (const [spot, name] of [['safe.fork', MODE_TITLE.safe], ['chance.mate', MODE_TITLE.mistakes]] as const) expect(on(spot).at(-1)).toContain(name);
    expect(says('work', { lost: lost({ time: 50 }) }).at(-1)).toContain(MODE_TITLE.rush);
  });
});

describe('"Am I getting better?"', () => {
  const on = (...changes: PartChange[]) => says('better', { parts: parts({ changes }) })[0];
  const up = change('blitz', 'Blunders a game', 1.9, 1.2, 'better', 'perGame'), down = change('rapid', 'Losses on the clock', 8, 26, 'worse');
  it('answers first, with what really changed', () => {
    expect(on()).toBe(`Not clearly. In ${MONTH} nothing changed more than luck can change it.`);
    expect(on(down)).toBe(`Not clearly, and one thing got worse in ${MONTH}: losses on the clock 26% in rapid, 8% before.`);
    expect(on(up)).toBe(`Yes. One thing got better in ${MONTH}: blunders a game 1.2 in blitz, 1.9 before.`);
    expect(on(up, up)).toBe(`Yes. Two things got better in ${MONTH}, for example blunders a game 1.2 in blitz, 1.9 before.`);
    expect(on(up, down)).toBe(`In part. Better in ${MONTH}: blunders a game 1.2 in blitz, 1.9 before. Worse: losses on the clock 26% in rapid, 8% before.`);
  });
  it('then the rating, and whether the training shows', () => {
    const r = says('better', { effects: [{ name: 'Allowing a fork', verdict: 'open' }] });
    expect(r[1]).toMatch(/^Your blitz pace is about \+\d+ a month, give or take \d+, so you may also be standing still\.$/);
    expect(r[2]).toBe('Is your training working? No clear change yet.');
    expect(says('better').some((s) => /training/.test(s))).toBe(false);   // he trained nothing, or nobody looked
  });
  it('a pace that is bigger than its doubt is called real, up or down', () => {
    const pace = (perMonth: number, give: number) => {
      const r = road('blitz', BLITZ);
      return says('better', { roads: roads({ ...r, fc: { ...r.fc, perMonth, give } }) })[1];
    };
    expect(pace(40, 25)).toBe('Your blitz pace is about +40 a month, give or take 25, so you are really climbing.');
    expect(pace(-40, 25)).toBe('Your blitz pace is about −40 a month, give or take 25, so you are really dropping.');
  });
  it('too few games to compare two months', () => {
    expect(says('better', { parts: parts({ months: { rapid: null, blitz: null } }) })[0]).toBe('Too early to say. I compare whole months, and one of them needs 15 analysed games.');
  });
  it('a rating that stands still', () => {
    expect(says('better', { roads: roads(road('blitz', climber('blitz', 500, 0))) })[1]).toMatch(/^Your blitz rating stays about the same, give or take \d+ a month\.$/);
  });
});

describe('"Will I reach my goal?"', () => {
  const on = (goal: { rating: number; months: number }) => says('goal', { roads: roads(road('blitz', BLITZ, goal)) });
  it('one sentence for each goal, with the word of its badge, then the forecast', () => {
    const r = road('blitz', BLITZ), a = likelyAt(r, addMonths(NOW, 3));
    const [first, second] = on({ rating: 1900, months: 12 });
    expect(first).toMatch(/^Blitz: you are behind\. 1900 by .+ needs \+80 a month, and your pace is about \+\d+ a month, give or take \d+\.$/);
    expect(second).toBe(`At this pace your blitz rating is about ${a.about} in 3 months, likely between ${a.low} and ${a.high}.`);
    expect(on({ rating: 920, months: 12 })[0]).toMatch(/^Blitz: you are on the way\. 920 by /);
    expect(on({ rating: 1020, months: 4 })[0]).toMatch(/^Blitz: too early to say\. 1020 by /);
    expect(on({ rating: 880, months: 4 })[0]).toBe('Blitz: you have reached your goal of 880.');
    expect(on({ rating: 1300, months: -1 })[0]).toBe('Blitz: the date of your goal is over. You can set a new one on Progress.');
  });
  it('a mode with too few games says so', () => {
    const r = says('goal', { roads: roads(road('blitz', BLITZ, { rating: 1900, months: 12 }), road('rapid', climber('rapid', 800, 0, 9), { rating: 1000, months: 6 })) });
    expect(r[0]).toBe('Rapid: too early to say. 9 rapid games in the last 8 weeks. A forecast needs about 30.');
    expect(r[1]).toMatch(/^Blitz: you are behind/);
    expect(r).toHaveLength(3);
  });
  it('without a goal: where the rating goes, and that he can set one', () => {
    const r = says('goal', { roads: roads(road('blitz', BLITZ)) });
    expect(r[0]).toMatch(/^At this pace your blitz rating is about \d+ in 3 months, likely between \d+ and \d+\.$/);
    expect(r[1]).toBe('You have no goal yet. You can set one on Progress.');
    expect(says('goal', { roads: roads(none('blitz')) })).toEqual(['No rated blitz games yet.', 'You have no goal yet. You can set one on Progress.']);
  });
});

describe('"What am I good at?"', () => {
  it('what he does better than the players he faces, each with its numbers', () => {
    expect(says('good', { parts: parts({ well: [part('opening', 'well', 75, 69), part('first', 'well', 62, 38), part('chances', 'well', 59, 51)] }) })).toEqual([
      'Three things you do better than the players you face.',
      'Your opening moves are 75% accurate, theirs 69%.',
      'In 62% of your games they make the first big mistake, not you.',
      'You use 59% of their mistakes, they use 51% of yours.',
    ]);
  });
  it('what got better, when there is room for it', () => {
    const r = says('good', { parts: parts({ well: [part('opening', 'well', 75, 69)], changes: [change('blitz', 'Accuracy', 68, 74, 'better')] }) });
    expect(r).toEqual(['One thing you do better than the players you face.', 'Your opening moves are 75% accurate, theirs 69%.', `Better in ${MONTH}: accuracy 74% in blitz, 68% before.`]);
  });
  it('earns no praise when nothing stands out', () => {
    expect(says('good')).toEqual(['Nothing stands out yet. You play most parts of the game like the players you face.', 'That is normal: chess.com gives you players of your own strength.']);
    expect(says('good', { parts: parts({ compared: false }) })).toEqual(['I am still comparing you with the players you face.', 'Ask me again in a few minutes.']);
    expect(says('good', { parts: parts({ games: 5, rest: PARTS.map((p) => part(p.id, 'unknown')) }) })).toEqual(['Too few games to say yet.', 'Ask me again when the engine has analysed more of them.']);
  });
});

describe('every answer', () => {
  const worlds: Partial<Facts>[] = [
    {}, { lost: lost({}) }, { lost: lost({ time: 30, slip: 10 }) }, { parts: parts({ costs: [], compared: false, months: {} }) }, { roads: roads(none('blitz')) },
    { parts: parts({ rest: PARTS.map((p) => part(p.id, 'work', 40, 60)), changes: [change('blitz', 'Accuracy', 68, 74, 'better'), change('rapid', 'Accuracy', 74, 68, 'worse'), change('rapid', 'Score', 50, 40, 'worse')] }) },
    { effects: [{ name: 'Allowing a fork', verdict: 'less' }] },
    { parts: parts({ rest: PARTS.map((p) => part(p.id, 'unknown', 40, null)) }) },
  ];
  it('is short, whole and in plain words', () => {
    for (const w of worlds) {
      for (const a of answersFrom(facts(w))) {
        expect(a.says.length, `${a.id}: ${a.says.join(' | ')}`).toBeGreaterThanOrEqual(a.id === 'all' ? 3 : 2);
        expect(a.says.length, `${a.id}: ${a.says.join(' | ')}`).toBeLessThanOrEqual(a.id === 'all' ? 7 : 4);
        for (const s of a.says) {
          expect(s).toMatch(/^[A-Z0-9].*[.?]$/);
          expect(s).not.toMatch(/undefined|null|NaN|–|—|!|\(\)|\.\.| {2}/);
          expect(s.length, s).toBeLessThan(200);
        }
      }
    }
  });
  it('nothing to say without a game', () => {
    expect(readyAnswers({ games: [], analyses: {}, settings: {}, now: NOW, book: null })).toEqual([]);
  });
  it('from saved games: the ratings alone say something before the engine has looked', () => {
    const r = readyAnswers({ games: BLITZ, analyses: {}, settings: { goals: {} }, now: NOW, book: null });
    expect(r.map((a) => a.id)).toEqual(['all', 'goal']);
  });
});
