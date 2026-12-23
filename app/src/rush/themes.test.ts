import { describe, expect, it } from 'vitest';
import type { LeakCause } from '../contracts/types';
import { LEAK_NAMES } from '../eval/names';
import { SPOT_ORDER } from '../eval/spots';
import { LICHESS_THEME, parseFocus, RUSH, THEME_NAMES, ownThemes, themesFromLichess } from './themes';

describe('rush themes', () => {
  it('has the agreed numbers', () => {
    expect(RUSH).toEqual({ strikes: 3, clock5: 300_000, clock3: 180_000, stepRating: 35, maxRating: 2000 });
  });

  it('maps the Lichess theme words', () => {
    const want: Record<string, string> = {
      fork: 'fork', pin: 'pin', skewer: 'skewer', discoveredAttack: 'discovered', doubleCheck: 'discovered',
      hangingPiece: 'hanging', trappedPiece: 'trapped', capturingDefender: 'removeDefender', deflection: 'removeDefender',
      attraction: 'removeDefender', mateIn1: 'mate1', mateIn2: 'mate2', backRankMate: 'backRank', defensiveMove: 'defence',
      quietMove: 'quiet', endgame: 'endgame', pawnEndgame: 'endgame', rookEndgame: 'endgame', queenEndgame: 'endgame',
      bishopEndgame: 'endgame', knightEndgame: 'endgame', promotion: 'promotion', advancedPawn: 'promotion', opening: 'opening',
    };
    expect(LICHESS_THEME).toEqual(want);
    expect(themesFromLichess('crushing middlegame short')).toEqual(['other']);
    expect(themesFromLichess('fork middlegame mateIn2 mate')).toEqual(['fork', 'mate2']);
    expect(themesFromLichess('pawnEndgame endgame advancedPawn')).toEqual(['endgame', 'promotion']);
  });

  it('a missed winning move takes its tags as themes', () => {
    expect(ownThemes(['discovered_attack', 'double_check'], 'missed_shot')).toEqual({ themes: ['discovered'], threat: [] });
    expect(ownThemes(['hanging_piece', 'removing_defender', 'trapped_piece'], 'missed_shot').themes).toEqual(['hanging', 'removeDefender', 'trapped']);
    expect(ownThemes(['back_rank_mate', 'mate_in_1', 'mate_in_2', 'promotion'], 'missed_shot').themes).toEqual(['backRank', 'mate1', 'mate2', 'promotion']);
    expect(ownThemes(['fork'], 'missed_shot')).toEqual({ themes: ['fork'], threat: [] });
    // nothing that can be named
    expect(ownThemes([], 'missed_shot')).toEqual({ themes: ['other'], threat: [] });
    expect(ownThemes(['unclear', 'mate_in_3'], 'missed_shot')).toEqual({ themes: ['other'], threat: [] });
  });

  it('a defending cause is a stop-their-threat puzzle; the tags are THEIR trick, kept apart', () => {
    for (const c of ['hung_piece', 'walked_into_tactic', 'missed_threat', 'allowed_mate'] as LeakCause[]) {
      expect(ownThemes(['fork'], c)).toEqual({ themes: ['defence'], threat: ['fork'] });
      expect(ownThemes([], c)).toEqual({ themes: ['defence'], threat: [] });
      expect(ownThemes(['unclear'], c)).toEqual({ themes: ['defence'], threat: [] });
    }
  });

  it('any other cause has no idea that can be named, with or without tags', () => {
    for (const c of ['quiet_mistake', 'opening_slip', 'endgame_technique', 'conversion_slip'] as LeakCause[]) {
      expect(ownThemes([], c)).toEqual({ themes: ['other'], threat: [] });
      expect(ownThemes(['fork', 'pin'], c)).toEqual({ themes: ['other'], threat: [] });
    }
  });

  it('names every theme in plain words with no dashes', () => {
    for (const n of Object.values(THEME_NAMES)) {
      expect(n.length).toBeGreaterThan(3);
      expect(n).not.toMatch(/[-–—]/);
    }
    expect(THEME_NAMES.fork).toBe('One piece attacks two');
  });

  it('reads the focus from the page address', () => {
    expect(parseFocus(null)).toBeNull();
    expect(parseFocus('')).toBeNull();
    expect(parseFocus('nonsense,toString')).toBeNull();
    expect(parseFocus('hung_piece,missed_shot,hung_piece,bogus')).toEqual(['hung_piece', 'missed_shot']);
  });

});

describe('the precise weak spots', () => {
  it('reads every weak spot and every old cause from the page address', () => {
    expect(parseFocus(SPOT_ORDER.join(','))).toEqual(SPOT_ORDER);
    expect(parseFocus(Object.keys(LEAK_NAMES).join(','))).toEqual(Object.keys(LEAK_NAMES));
    expect(parseFocus('safe.into_take,chance.fork,hung_piece,bogus,safe.into_take')).toEqual(['safe.into_take', 'chance.fork', 'hung_piece']);
    expect(parseFocus('constructor,__proto__')).toBeNull();
  });

  it('the player\'s own position gets its theme from its weak spot when the spot names a pattern', () => {
    expect(ownThemes([], 'missed_shot', 'chance.free_piece')).toEqual({ themes: ['hanging'], threat: [] });
    expect(ownThemes(['pin'], 'missed_shot', 'chance.fork')).toEqual({ themes: ['pin'], threat: [] });
    expect(ownThemes([], 'opening_slip', 'chance.fork')).toEqual({ themes: ['fork'], threat: [] });
    expect(ownThemes(['fork'], 'opening_slip', 'safe.fork')).toEqual({ themes: ['defence'], threat: ['fork'] });
    expect(ownThemes([], 'quiet_mistake', 'safe.into_take')).toEqual({ themes: ['defence'], threat: [] });
    // no pattern to see: left out, as before
    expect(ownThemes([], 'quiet_mistake', 'better.calm')).toEqual({ themes: ['other'], threat: [] });
    expect(ownThemes([], 'missed_shot', 'chance.later')).toEqual({ themes: ['other'], threat: [] });
    expect(ownThemes([], 'missed_shot', 'chance.trade')).toEqual({ themes: ['other'], threat: [] });
  });
});
