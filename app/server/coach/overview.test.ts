// The coach's overview of a lost game gives the same reason as the game's report, so the two never disagree.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord } from '../../src/contracts/types';
import { sanToWords } from '../../src/coach/protocol';
import { SPECIAL_VERSION } from '../../src/core/special';
import { leftCourseIn } from '../../src/course/inGame';
import { lossStory, whyLost } from '../../src/eval';
import { madeUpChances, madeUpGame } from './madeUp';
import { newSession } from './session';
import type { ToolCtx } from './toolKit';
import { runTool } from './tools';

const game = (over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', source: 'app', pgn: '', playedAt: 0, timeControl: '600', baseSeconds: 600, incrementSeconds: 0, speed: 'rapid', rated: false,
  playerColor: 'white', playerName: 'Me', opponentName: 'Bot', result: 'loss', termination: 'checkmate', plyCount: 12, ...over,
});

/** The player's chance at each of their turns, then at the end. */
function analysis(chances: number[], end: number): GameAnalysis {
  const moves = chances.flatMap((w, k) => {
    const next = k + 1 < chances.length ? chances[k + 1] : end;
    const base = { moveNumber: k + 1, fenBefore: '', fenAfter: '', phase: 'middlegame', loss: 0, accuracy: 80, clockState: 'normal', decided: false };
    return [
      { ...base, ply: 2 * k + 1, san: 'Nf3', uci: 'g1f3', color: 'white', isPlayer: true, winBefore: w, winAfter: next },
      { ...base, ply: 2 * k + 2, san: 'a6', uci: 'a7a6', color: 'black', isPlayer: false, winBefore: 100 - next, winAfter: 100 - next },
    ];
  }) as unknown as MoveRecord[];
  return { id: 'g1', gameId: 'g1', budgetVersion: 't', analysedAt: 0, status: 'complete', moves, ledger: [], chances: [], threats: [], summary: { accuracy: 70 } } as unknown as GameAnalysis;
}

async function overview(g: GameRecord, a: GameAnalysis) {
  const ctx = { s: newSession('overview-1', g.id, 'test'), game: g, analysis: a, engine: { analyse: async () => [], close: () => {} }, emit: () => {} } as ToolCtx;
  return JSON.parse((await runTool(ctx, 'get_game_overview', {})).content);
}

describe("why a game was lost, in the coach's overview", () => {
  it('is the reason and the move of the report', async () => {
    const a = analysis([50, 80, 85, 20, 10], 5);
    const { head, text } = lossStory(whyLost(game(), a)!);
    expect((await overview(game(), a)).why_he_lost).toEqual({ his_report_says: `${head}. ${text}`, the_move: { ply: 5, move_number: 3, san: 'Nf3', words: 'knight to f3' } });
  });
  it('names no move when none is to blame', async () => {
    const [g, a] = [game({ termination: 'timeout' }), analysis([50, 55, 60, 58], 60)];
    const { head, text } = lossStory(whyLost(g, a)!);
    expect(text).toMatch(/time ran out/);
    expect((await overview(g, a)).why_he_lost).toEqual({ his_report_says: `${head}. ${text}` });
  });
  it('is not there for a game that was not lost', async () => {
    expect(await overview(game({ result: 'win' }), analysis([50, 80, 85, 20, 60], 90))).not.toHaveProperty('why_he_lost');
  });
  it('comes with the better move and the reason on the board, so that one look is enough', async () => {
    const g = madeUpGame({ plyCount: 60, playedAt: Date.now() });
    const o = await overview(g, madeUpChances(g, [52, 52, 55, 55], 15, { 3: { spot: 'safe.fork', best: 'Nxd4', refutation: ['d8g5'] } }));
    expect(o.why_he_lost.the_move).toMatchObject({ ply: 7, san: 'Nxe5', better_move: { san: 'Nxd4' }, what_went_wrong: { steps: expect.arrayContaining([expect.stringMatching(/queen/)]) } });
    expect(o.his_costly_moves_biggest_first[0]).toMatchObject({ ply: 7, kind: 'safe.fork', kind_of_mistake: 'Threat? Allowing a fork (Safe?)' });
    expect(o).toMatchObject({ his_color: 'white', opponent: 'Bot', when: expect.stringContaining('today'), result: 'lost' });
  });
});

describe('what else the overview knows', () => {
  it('something he did well, when there is something', async () => {
    const g = madeUpGame({ result: 'win', plyCount: 60 });
    const a = madeUpChances(g, [52, 52, 55, 80], 85);
    expect(await overview(g, a)).not.toHaveProperty('he_did_well');
    Object.assign(a.moves.find((m) => m.ply === 5)!, { special: 'great', specialWhy: { turned: true } });
    a.specialVersion = SPECIAL_VERSION;
    expect((await overview(g, a)).he_did_well).toEqual({ ply: 5, move_number: 3, san: 'Bc4', words: 'bishop to c4', what: 'a Great move' });
  });
  it('a move of Black\'s is named as the game has it, and a long clean stretch counts too', async () => {
    const g = madeUpGame({ playerColor: 'black', result: 'win', plyCount: 60 });
    const a = madeUpChances(g, [52, 52, 55, 80], 85);
    const his = a.moves.filter((m) => m.isPlayer);
    Object.assign(his[1], { special: 'great', specialWhy: { turned: true } });
    a.specialVersion = SPECIAL_VERSION;
    expect((await overview(g, a)).he_did_well).toMatchObject({ san: his[1].san, words: expect.not.stringContaining('...'), what: 'a Great move' });
    const calm = { ...a, specialVersion: undefined, moves: Array.from({ length: 24 }, (_, i) => ({ ...a.moves[i % a.moves.length], ply: i + 1, moveNumber: Math.ceil((i + 1) / 2), isPlayer: i % 2 === 1, special: undefined, loss: 1, winBefore: 50 })) };
    expect((await overview(g, calm)).he_did_well).toMatchObject({ what: 'the last of 12 moves in a row without a mistake' });
  });
  it('where he left an opening of the course, and what the course plays there', async () => {
    const g = madeUpGame({ playerColor: 'black', pgn: '1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 *', plyCount: 60 });
    const left = leftCourseIn(g)!;
    expect((await overview(g, madeUpChances(g, [50, 50, 50, 50], 40))).left_the_openings_course).toEqual({
      opening: left.opening.title, ply: 6, move_number: 3, he_played: { san: 'Bf5', words: 'bishop to f5' },
      the_course_plays: { san: left.course.san, words: sanToWords(left.course.san) }, because: left.course.idea,
    });
  });
});
