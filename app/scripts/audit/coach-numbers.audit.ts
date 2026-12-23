// Does the check of the numbers the coach says (server/coach/numbers.ts) stop anything true, and does it catch a wrong rating?
// It goes back week by week through the player's saved games. The facts are the player file of that week. Read against it: every
// sentence the app's own rules say (the file, the ready answers, the evaluation), and ratings and counts of that week put into the
// words of somebody who talks: all true. Then the same with a wrong number. No AI, no engine; it only READS the saved data.
//   AUDIT_DATA  folder with the saved data (default: local-data of this app)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/coach-numbers.audit.ts --silent=false
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readyAnswers } from '../../src/coach/brain/progress';
import { goalsOf } from '../../src/eval/goal';
import { lossReport, monthsBack } from '../../src/eval/lossReport';
import { roadFor } from '../../src/eval/road';
import { takeSentences } from '../../server/coach/check';
import { setDataDir } from '../../server/coach/data';
import { evaluationOf } from '../../server/coach/evaluation';
import { numbersOf, wrongNumber } from '../../server/coach/numbers';
import { playerFileFrom, savedPlayer } from '../../server/coach/playerFile';

const WEEK = 7 * 86_400_000;
const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const sentences = (t: string) => t.split('\n').flatMap((l) => takeSentences(l.replace(/^(- |\d+\. |## )/, ''), true).sentences);
/** Without any facts the check stops every number it reads. */
const reads = (x: string) => wrongNumber(x, []) !== null;

/** His ratings of that week as a coach may say them; some with a number that is no rating of his at all. */
const ratingTalk = (mode: string, v: number, other: string, w: number | null) => {
  const to = (by: number) => Math.round(v / by) * by;
  return [
    `Your ${mode} rating is ${v}.`, `You're at ${v} in ${mode} right now.`, `You are ${v} in ${mode}.`, `Right now you're ${v} in ${mode}, and that is fine.`, `Your ${mode} rating is still ${v}.`,
    `You're at about ${to(10)} in ${mode}.`, `Your ${mode} rating is around ${to(25)}.`, `In ${mode} you're at ${v}.`, `In ${mode}, you are at ${v}, and it hardly moves.`, `${v} in ${mode}.`, `Your ${mode} is ${v}.`,
    `Your ${mode} rating is ${v}, ${Math.abs(1000 - v)} points from 1000.`, `You're at ${v} in ${mode}, so ${Math.ceil((v + 1) / 100) * 100} is the next round number.`, `You're at ${v} in ${mode}, and 1000 is not far.`,
    `A good next step is ${to(50) + 50} in ${mode}.`, `Try to get to ${to(50) + 50} in ${mode} before you think of 2000.`, `Players at ${to(100)} in ${mode} rarely know the theory.`, `Your ${mode} rating is in the ${Math.floor(v / 100) * 100}s.`,
    ...(w ? [`You're at ${v} in ${mode} and ${w} in ${other}.`, `Your ${mode} rating is ${v}, your ${other} rating is ${w}.`, `${v} in ${mode} and ${w} in ${other}.`, `Your ${v > w ? mode : other} rating is ${Math.abs(v - w)} points higher.`] : []),
  ];
};

describe('the check of the numbers the coach says', () => {
  it('stops nothing true, and most of what is wrong', async () => {
    setDataDir(process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data'));
    const all = await savedPlayer();
    const n = { weeks: 0, appSentences: 0, appWithANumberItReads: 0, talkSentences: 0, talkWithANumberItReads: 0, stopped: 0, wrongOnes: 0, wrongOnesStopped: 0 };
    const stopped: string[] = [], missed: string[] = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let back = 0; back < 60; back++) {
      const now = all.now - back * WEEK;
      const games = all.games.filter((g) => g.playedAt < now);
      if (games.length < 25) break;
      const before = <T extends { at: number }>(l: T[]) => l.filter((x) => x.at < now);
      const d = { ...all, now, games, answers: before(all.answers), runs: before(all.runs), looks: before(all.looks), wins: before(all.wins), lessons: before(all.lessons), days: back ? [] : all.days, missions: all.missions.filter((m) => m.from < now) };
      const file = playerFileFrom(d), known = numbersOf([file]);
      n.weeks++;
      const app = [file, ...readyAnswers(d).flatMap((r) => r.says), ...(['all', 'blitz', 'rapid'] as const).flatMap((s) => strings(evaluationOf(d, s)))].flatMap(sentences);
      const [rapid, blitz] = (['rapid', 'blitz'] as const).map((s) => roadFor(games, goalsOf(all.settings), s, now).current);
      const lost = lossReport(games, d.analyses, { speed: 'all', from: monthsBack(now, 3) }), of = lost.lost.length;
      const talk = [
        ...(rapid ? ratingTalk('rapid', rapid, 'blitz', blitz) : []), ...(blitz ? ratingTalk('blitz', blitz, 'rapid', rapid) : []),
        ...lost.groups.filter((g) => g.games.length).flatMap(({ games: { length } }) => [`${length} of your ${of} lost games went that way.`, `That was ${length} out of ${of} games.`, `${of - length} of your last ${of} losses had another reason.`]),
      ];
      const look = (list: string[], kind: 'app' | 'talk') => {
        for (const x of new Set(list)) {
          n[`${kind}Sentences`]++;
          if (reads(x)) n[`${kind}WithANumberItReads`]++;
          const why = wrongNumber(x, known);
          if (why) { n.stopped++; stopped.push(`${why}  <-  ${x}`); }
        }
      };
      look(app, 'app');
      look(talk, 'talk');
      for (const x of new Set(talk.filter(reads))) {
        const by = (d3: boolean) => (rnd() < 0.5 ? -1 : 1) * (d3 ? 30 + Math.round(rnd() * 200) : 1 + Math.round(rnd() * 8));
        const bad = x.replace(/\d{3,4}|\d+(?= (?:out )?of )/, (v) => String(Number(v) + by(v.length > 2)));
        if (/-\d|\b\d{1,2} in /.test(bad)) continue;
        n.wrongOnes++;
        if (wrongNumber(bad, known)) n.wrongOnesStopped++; else missed.push(bad);
      }
    }
    console.log(JSON.stringify(n, null, 1));
    console.log(`\ntrue, and stopped (${stopped.length}):\n${stopped.slice(0, 40).join('\n')}`);
    console.log(`\nwrong, and not stopped (${missed.length}):\n${missed.slice(0, 25).join('\n')}`);
    expect(n.appWithANumberItReads + n.talkWithANumberItReads).toBeGreaterThan(0);
    // more than 1 in 200 of the sentences it reads, and the check does more harm than good
    expect(n.stopped / (n.appWithANumberItReads + n.talkWithANumberItReads)).toBeLessThan(1 / 200);
  });
});
