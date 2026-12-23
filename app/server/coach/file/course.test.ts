// The openings course in the player file: their openings, how far they are, and the advice on what to learn next. Made up.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPENINGS, openingById } from '../../../src/course/lines';
import { openingMap, pickOpening } from '../../../src/course/map';
import type { CourseProgress } from '../../../src/course/types';
import { adviceWords } from '../../../src/ui/course/words';
import { madeUpGame } from '../madeUp';
import { coursePart, type CourseSaved } from './course';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 18).getTime();
const saved = (over: Partial<CourseSaved> = {}): CourseSaved => ({ games: [], analyses: {}, book: null, now: NOW, progress: {}, ...over });
const learned = (id: string, over: Partial<CourseProgress> = {}): CourseProgress => ({ id, attempts: 3, cleanRuns: 3, slips: 0, learnedAt: NOW - DAY, lastAt: NOW - DAY, dueAt: NOW + 6 * DAY, fresh: 0, ...over });
const of = (...l: CourseProgress[]) => Object.fromEntries(l.map((p) => [p.id, p]));
const caro = openingById('caro-kann')!;
/** Games as Black against 1.d4, all lost, among wins against 1.e4. */
const blackGames = (n: number) => Array.from({ length: n }, (_, i) => madeUpGame({
  id: `g${i}`, source: 'chesscom', playedAt: NOW - (i + 1) * DAY, plyCount: 60, playerColor: 'black',
  pgn: i % 3 ? '1. e4 c6 2. d4 d5 3. Nc3 dxe4 *' : '1. d4 d5 2. c4 e6 3. Nc3 Nf6 *', result: i % 3 ? 'win' : 'loss',
}));

describe('the openings course', () => {
  it('each of their openings: how many lines they know, and the next step, in the words of its card', () => {
    const [a, b, c] = caro.lines;
    const p = coursePart(saved({ progress: of(learned(a.id), learned(b.id, { dueAt: NOW - DAY }), { id: c.id, attempts: 1, cleanRuns: 1, slips: 0, lastAt: NOW }) }));
    expect(p.title).toBe('The openings course');
    expect(p.lines[0]).toBe(`Caro-Kann with Black: 2 of ${caro.lines.length} lines learned, 1 line to refresh.`);
    // the other one they play, not begun yet
    expect(p.lines[1]).toBe(`Ponziani with White: 0 of ${openingById('ponziani')!.lines.length} lines learned, starts with the plan.`);
    expect(p.lines).toHaveLength(2);
  });

  it('one they have begun beside their two stands there too', () => {
    const slav = openingById('slav')!;
    const p = coursePart(saved({ progress: of({ id: slav.lines[0].id, seenAt: NOW, attempts: 0, cleanRuns: 0, slips: 0 }) }));
    expect(p.lines[2]).toBe(`Slav with Black: 0 of ${slav.lines.length} lines learned, 1 line to practise.`);
  });

  it('the advice of "What people play against you", word for word', () => {
    const games = blackGames(30);
    const p = coursePart(saved({ games }));
    const pick = pickOpening((['white', 'black'] as const).map((side) => openingMap(games, side, OPENINGS, NOW)), (o) => (o.main ? 'some' : 'none'))!;
    expect(p.lines.at(-1)).toBe(`What people play against them. Their page says: "Learn the Slav next. ${adviceWords(pick)}"`);
    expect(p.lines.at(-1)).toContain('You meet 1.d4 in 33% of your games with Black');
  });

  it('the first words of the advice are the ones on the card', () => {
    const card = readFileSync(new URL('../../../src/ui/course/MapCard.tsx', import.meta.url), 'utf8');
    expect(card).toContain("pick.known === 'some' ? `Go on learning ${openingInWords(pick.opening.title)}.` : `Learn ${openingInWords(pick.opening.title)} next.`");
  });

  it('nothing before there is a game or a line', () => {
    expect(coursePart(saved()).lines).toEqual([]);
  });
});
