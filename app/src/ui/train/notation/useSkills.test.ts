import { describe, expect, it } from 'vitest';
import type { NotationAnswer } from '../../../notation/types';
import { skillsAfter } from './useSkills';

const a = (target: string, ms: number, side: 'white' | 'black', ok = true): NotationAnswer => ({ mode: 'square', target, side, ms, ok, at: ms });

describe('his skills, kept up to date one answer at a time', () => {
  it('adding the new answers gives the same skills as working out the whole history again', () => {
    const first = [a('e4', 900, 'white'), a('d5', 1200, 'black'), a('e4', 3000, 'white', false)];
    const more = [...first, a('h8', 1500, 'black'), { ...a('e4', 2000, 'white'), mode: 'move' as const }, a('a1', 800, 'white')];
    const step = skillsAfter(more, { list: first, skills: skillsAfter(first) });
    expect(step).toEqual(skillsAfter(more));
  });
  it('a history loaded afresh is worked out from the start', () => {
    const first = [a('e4', 900, 'white')];
    const loaded = [a('c3', 700, 'white'), a('e4', 900, 'white')]; // new objects, older answers first
    expect(skillsAfter(loaded, { list: first, skills: skillsAfter(first) })).toEqual(skillsAfter(loaded));
  });
});
