import { describe, expect, it } from 'vitest';
import type { Drill, LeakCause, TacticTag } from '../contracts/types';
import { ownPuzzle } from './own';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A checked position, as core/drills.ts checkedDrills hands it over. */
function drill(cause: LeakCause = 'missed_shot', tags: TacticTag[] = ['fork'], over: Partial<Drill> = {}): Drill {
  return {
    id: 'g1:7', kind: 'mistake', fen: START, sideToMove: 'white', acceptedUci: ['e2e4'], goodUci: ['d2d4'], bestSan: 'e4', playedSan: 'a3', cause, tags,
    gameId: 'g1', ply: 7, createdAt: 0, box: 0, dueAt: 0, attempts: 0, correct: 0, ...over,
  };
}

describe('one of his own positions as a puzzle', () => {
  it('every right move and every good one counts; the solution is the best one', () => {
    const p = ownPuzzle(drill('missed_shot', ['fork'], { acceptedUci: ['e2e4', 'g1f3'] }))!;
    expect(p.accepted).toEqual(['e2e4', 'g1f3', 'd2d4']);
    expect(p.solution).toEqual(['e2e4']);
    expect(p).toMatchObject({ id: 'own:g1:7', source: 'own', fen: START, rating: 1000, cause: 'missed_shot', gameId: 'g1', ply: 7 });
    expect(p.lead).toBeUndefined();
  });

  it('a defending cause is a stop-their-threat puzzle and keeps their trick apart; a missed win keeps its tags', () => {
    const a = ownPuzzle(drill('hung_piece', ['hanging_piece']))!;
    expect(a.themes).toEqual(['defence']);
    expect(a.threat).toEqual(['hanging']);
    expect(a.playedSan).toBe('a3');
    const b = ownPuzzle(drill('missed_shot', ['pin', 'skewer']))!;
    expect(b.themes).toEqual(['pin', 'skewer']);
    expect(b.threat).toBeUndefined();
  });

  it('a calm position is a puzzle too, and names no idea', () => {
    expect(ownPuzzle(drill('quiet_mistake', []))!.themes).toEqual(['other']);
    expect(ownPuzzle(drill('conversion_slip', ['fork']))!.themes).toEqual(['other']);
  });

  it('carries the precise weak spot of the position', () => {
    expect(ownPuzzle(drill('hung_piece', [], { spot: 'safe.into_take' }))).toMatchObject({ spot: 'safe.into_take', cause: 'hung_piece', themes: ['defence'] });
    // a free piece he did not take names its idea even without a tag
    expect(ownPuzzle(drill('opening_slip', [], { spot: 'chance.free_piece' }))).toMatchObject({ spot: 'chance.free_piece', themes: ['hanging'] });
  });

  it('nothing for a position whose saved moves cannot be played', () => {
    expect(ownPuzzle(drill('missed_shot', ['fork'], { acceptedUci: ['e2e5'], goodUci: [] }))).toBeNull();
  });
});
