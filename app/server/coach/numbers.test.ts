// A rating or a count that stands in no fact of the talk is not said. Everything else is left alone.
import { describe, expect, it } from 'vitest';
import { factsSaid, numberCheck, numbersOf, wrongNumber } from './numbers';
import { readerFor } from './reader';
import { newSession } from './session';

const FILE = `## The player
- Rapid: 1287 now, about +10 a month. Goal 2400 by 30 Jun 2028.
- Blitz: 902 now, 1,412 at best.
## Why the player loses (the 156 lost games of the last 3 months)
- You were winning and it got away: 66 (42%)`;
const TOOL = '{"found":48,"won":12,"games":[{"opponent":"someone","his_rating":1274}]}';
const known = numbersOf([FILE, TOOL, 'I want to be 1500 in rapid by summer']);
const stops = (s: string) => wrongNumber(s, known);

describe('a rating of his', () => {
  it('that stands in no fact is stopped, with the reason', () => {
    expect(stops('Your rapid rating is 1330.')).toBe('The rating 1330 stands in none of the facts of this talk. Say what the facts say, or that you do not know it.');
    for (const s of [
      "You're at 1040 in blitz.", 'You are 1040 in blitz right now.', 'You were at 1150 in rapid in October.', 'Your blitz rating went from 880 to 902.', 'Your rating was 1,750 then.',
      'About 1360 in rapid right now, and 902 in blitz.', 'In blitz you are at 1040.', 'Your blitz is 1040.', 'You stand at 1330 in rapid.',
    ]) expect(stops(s), s).toMatch(/^The rating [\d,]+ stands in none/);
  });

  it('from the facts passes, also rounded when it says so, and what he said himself', () => {
    for (const s of [
      'Your rapid rating is 1287.', "You're at 1287 in rapid and 902 in blitz.", 'Your best blitz rating was 1412.', 'Your best blitz rating was 1,412.', "You're at about 1290 in rapid.", 'You are almost 1300 in rapid.',
      "You're around 900 in blitz.", 'You were at 1274 in that rapid game.', 'You said 1500 in rapid by summer.', 'Your rapid rating is 1287, and your goal is 2400.',
    ]) expect(stops(s), s).toBeNull();
  });

  it('advice, other players and other numbers are not his rating', () => {
    for (const s of [
      'A good next step is 1350 in rapid.', 'Go for 1350 in rapid first.', 'If your rapid rating is 1700 one day, look at this again.', 'Most players under 1400 lose games this way.',
      'Players around 1600 in rapid know this opening.', 'You played 512 games in rapid and blitz.', 'Your blitz rating gained 120 points.', 'Since 2026 your rapid rating climbs.', 'Your blitz game had 104 moves.',
      "You're at 1287 in rapid, so 1300 is close.", 'Your rapid rating is 1287, 113 away from 1400.', 'You were up 120 in rapid this month.', 'Your rapid rating is 385 higher.', 'Your blitz rating is in the high 400s.',
      'You have 600 seconds in rapid.', 'Your puzzle level is 1350.', 'You are 150 points away in rapid.', 'Your rating will be 950 soon.', 'Set your rapid goal to 950.', 'Your opponent was rated 930.',
    ]) expect(stops(s), s).toBeNull();
  });
});

describe('so many of so many', () => {
  it('both numbers have to stand together in one fact', () => {
    for (const s of ['You won 12 of those 48 games.', '12 out of 48 games were wins.', '66 of your 156 lost games were already won.']) expect(stops(s), s).toBeNull();
    expect(stops('You won 31 of your last 48 games.')).toBe('"31 of 48" stands in none of the facts of this talk. Say what the facts say, or leave the number out.');
    expect(stops('You won 12 of your last 60 games.')).toMatch(/^"12 of 60"/);
    expect(stops('66 of those 48 games were lost.')).toMatch(/^"66 of 48"/);
    expect(stops('You got 21 of the 30 puzzles right.')).toMatch(/^"21 of 30"/);
  });

  it('a few rows can be counted, and "out of 100" is not a count', () => {
    for (const s of ['You won 3 of your last 5 games.', '7 of the 20 are draws.', 'Your winning chance is 51 out of 100.', 'It happened on 3 of 4 evenings.', 'Move 12 of 31 is the one.']) expect(stops(s), s).toBeNull();
  });
});

/** Sentences a coach may well say, and all of them fine by the facts above or true of chess in general. None may be stopped. */
const FINE = `
1200 in rapid is a good first year for a grown-up.
1400 in rapid, that is where openings begin to matter.
1600 in rapid here is about 1300 at a chess club.
Around 1900 in blitz people know their theory.
Say you are 1600 in rapid, then you meet this every day.
Imagine you're 1800 in blitz and somebody plays this.
By the time you are 1400 in rapid you will laugh about it.
Before you were 1100 in rapid you lost pieces in every game.
You are stronger than a 1100 in rapid.
Maybe you are 1350 in rapid by spring.
You may be 1350 in rapid by spring.
It takes most people a year from 1200 to 1400 in rapid.
From 1287 to 1400 is a long way, but not a mountain.
Getting to 2400 means about 1,100 points more.
2400 is a very big goal.
Your goal of 2400 is far away, so take 1400 as the first stop.
A rating is only a guess about your next game.
Your rating is not who you are.
Your rapid rating is 385 points above your blitz rating.
Your blitz rating is about 400 below your rapid rating.
Your rapid rating is a bit under 1300.
Your rapid rating is almost 1300.
Your rapid rating stays between 1250 and 1320.
You lose about 8 points when you lose a game.
You won 100 points in rapid since October.
You were 300 points lower a year ago.
Your rapid rating is up 87 since the summer.
Your blitz rating is down 120 from its best.
In blitz you're about 385 lower.
A bishop is worth 3 pawns, a queen 9.
A knight in the middle reaches 8 of the 64 squares.
Only 7 of the 32 pieces are left.
You used 180 of your 600 seconds before move 10.
You have 18 of the 30 minutes left today.
You thought for 3 seconds or less on 12 of your 38 moves.
On move 24 of 41 you were still winning.
That is 1 of 25 games.
It happens in 1 out of 50 games.
It decides 9 out of 10 games at this level.
You win 3 of 4 games when you castle early.
Two in three of your losses come from one move.
You lost 156 games in the last 3 months.
You played 512 games, and 156 of them were lost.
You played 30 games in blitz this week.
Your blitz game from 12 December lasted 104 moves.
Your rapid game took 600 seconds of your clock.
You beat a 1330 in blitz.
Your opponent had 1330 in rapid.
He was rated 1330, a bit more than you.
They were 1040 in blitz, so you were the favourite.
You are paired with players between 1200 and 1350 in rapid.
Your puzzle level is about 1300.
Puzzles go up to 1800 in Puzzle rush.
You solved 120 puzzles this month.
You have 300 seconds in blitz and 600 in rapid.
In 2026 your rapid rating went up.
Your rapid rating is from 2026.
You started in 2025 in rapid.
Magnus Carlsen is above 2800 in blitz.
The computer on level 5 plays like a 1600 in rapid.
You asked for 1500 in rapid by summer.
Three good weeks can bring 50 points in rapid.
Rapid is 10 minutes or more for each side.
You are 13 points from 1300 in rapid.
You're 113 points from 1400 in rapid.
You were 24 moves deep in a rapid game.
You're 5 games into this week.
You are at move 12 in your rapid game.
You're at 95% in rapid for safe moves.
Your rapid rating is 1287 (it was 1274 before that game).
Yes, you're a bit better in rapid: 1287 there against 902 in blitz.
Your rapid number is 385 points higher, so rapid suits you more.
In rapid you are somewhere around 1290, in blitz around 900.
You're close to 1300 in rapid, just 13 points short.
You climbed from 1274 to 1287 in rapid with that win.
You were at 1274 in rapid when that game began.
Your rapid rating was 1274 back then, and it's 1287 today.
Your blitz rating once stood at 1,412.
Your best in blitz is 1,412, so you have been far higher than now.
Your blitz rating has fallen a long way from 1412.
You are at 902 in blitz, which is 510 below your best.
Your rating in blitz is 902.
Your current rapid rating is 1287.
Your chess.com rating in rapid is 1287.
Your blitz rating sits at 902.
You're 902 in blitz and 1287 in rapid, so play more rapid for now.
Honestly, 2400 by the end of 2027 is a very steep climb from 1287.
At +10 a month you'd be at about 1400 in a year.
At this speed you gain about 120 points a year in rapid.
To gain 100 points in rapid you have to win about 13 more games than you lose.
Winning against somebody rated 1300 gives you about 8 points.
Losing to a 1100 costs more than losing to a 1400.
Between 1300 and 1400 people hang fewer pieces.
At 1400 in rapid your opponents take every free piece.
Under 1400, openings decide almost nothing.
A 1400-rated player still misses forks.
Someone at 1900 sees that in a second.
You don't have to be 1900 in rapid to enjoy this opening.
Nobody is 2400 in rapid after three months.
You're not a 900 in blitz because of your openings.
You're playing like a 1400 in rapid in the opening.
That was the game of a 1600 in blitz.
In that game you played like 1600 in rapid.
Your play in this game was worth about 1500 in rapid.
Bullet at 800 is mostly about the clock.
You're down to 880 in blitz after a bad evening, that happens.
You were winning 66 of the 156 games you lost.
In 66 of your 156 losses you were ahead at some point.
Of the 156 games you lost, 66 were already won.
You won 12 of the 48 games against that opening.
You won 12 of 48, that is one in four.
You lost 90 of your 156 lost games without ever being clearly ahead.
Three of your last ten games ended on the clock.
You used 40 of the 60 minutes for one opening.
Out of 24 chances in this game you took most.
Black has 20 first moves to choose from, White too.
Your king had only 1 of 8 squares left.
Put 5 of your 8 pawns on dark squares.
You played 9 of your 10 games after 11 in the evening.
In 25 of 100 games your clock runs very low.
The first 10 of your 41 moves were fast.
You found 17 of the 22 best moves in the endgame.
You needed 41 moves for a game that was won at move 24.
A game of 5 minutes gives you 300 seconds.
In 3 minutes blitz you have 180 seconds for the whole game.
Your last blitz game was number 1,204.
You have played 1204 games in all.
You've played 640 games in rapid and 560 in blitz.
You're 640 games into your chess life.
In rapid you have 640 games behind you.
Your blitz rating changes by 100 points in a week, that's normal.
Your bullet rating doesn't matter.
Your rapid rating is what counts.
Your rapid rating is not low.
Your rapid rating is 2 points off your best.
Your rapid rating was three digits all year.
Your rapid rating is in the best 60% of all players.
You're in the middle of all players in rapid.
You were better in 2024 in blitz.
`.trim().split('\n');

it('what a coach may well say is never stopped', () => {
  expect(FINE.filter((x) => stops(x)).map((x) => `${x} -> ${stops(x)}`)).toEqual([]);
});

describe('what counts as a fact of the talk', () => {
  it('the player file, his words, what the app wrote, and every result of a tool; not what the coach said', () => {
    const s = newSession('numbers-facts', undefined, 'test');
    s.playerFile = 'Rapid: 1287 now.';
    s.messages = [
      { role: 'user', content: 'I was 1201 once' },
      { role: 'assistant', content: [{ type: 'text', text: 'You were 1202.' }, { type: 'tool_use', id: 't', name: 'find_games', input: { rating: 1203 } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '{"his_rating":1204}' }, { type: 'text', text: '[New games] 1205' }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'u', content: [{ type: 'text', text: '{"his_rating":1206}' }] }] },
    ] as never;
    const of = numbersOf(factsSaid(s));
    for (const n of [1287, 1201, 1204, 1205, 1206]) expect(wrongNumber(`Your rapid rating is ${n}.`, of), String(n)).toBeNull();
    for (const n of [1202, 1203]) expect(wrongNumber(`Your rapid rating is ${n}.`, of), String(n)).not.toBeNull();
  });

  it('stops one answer twice at most: he always gets it, even if the check should be wrong', () => {
    const s = newSession('numbers-twice', undefined, 'test');
    s.playerFile = FILE;
    const reader = readerFor(s, {});
    // each try of the model gets a reader of its own; the two stops count for all of them together
    expect(reader().read('Your rapid rating is 1330.').ok).toBe(false);
    expect(reader().read('Your rapid rating is 1287.').ok).toBe(true);
    expect(reader().read('Your blitz rating is 1330.').ok).toBe(false);
    expect(reader().read('Your rapid rating is 1330.').ok).toBe(true);
    // the next answer counts from the start
    expect(readerFor(s, {})().read('Your rapid rating is 1330.').ok).toBe(false);
  });

  it('hangs behind the check of moves: what that one stops stays as it is', () => {
    const s = newSession('numbers-check', undefined, 'test');
    s.playerFile = FILE;
    const check = numberCheck(s), no = { ok: false as const, reason: 'There is no square k9.', mention: 'k9' };
    expect(check('Your rapid rating is 1330.', no)).toBe(no);
    expect(check('Your rapid rating is 1287.', { ok: true })).toEqual({ ok: true });
    expect(check('Your rapid rating is 1330.', { ok: true })).toMatchObject({ ok: false, mention: 'a number' });
  });
});
