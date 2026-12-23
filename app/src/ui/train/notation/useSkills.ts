// His skills per side (skill.ts), kept up to date as he answers: a new answer is added to the skills already worked out
// instead of going through his whole history again; a history loaded afresh is worked out from the start.
import { useRef } from 'react';
import type { Color } from '../../../contracts/types';
import { buildSkill, withAnswer, type SideSkill } from '../../../notation/skill';
import type { NotationAnswer } from '../../../notation/types';

export type Skills = Record<Color, SideSkill>;

/** The skills after `history`, using `before` (the skills after an earlier history) when `history` only adds to it. */
export function skillsAfter(history: NotationAnswer[], before?: { list: NotationAnswer[]; skills: Skills }): Skills {
  const n = before?.list.length ?? 0;
  if (before && n > 0 && history.length >= n && history[n - 1] === before.list[n - 1]) {
    let skills = before.skills;
    for (const a of history.slice(n)) skills = { ...skills, [a.side]: withAnswer(skills[a.side], a) };
    return skills;
  }
  return { white: buildSkill(history, 'white'), black: buildSkill(history, 'black') };
}

export function useSkills(history: NotationAnswer[]): Skills {
  const memo = useRef<{ list: NotationAnswer[]; skills: Skills } | undefined>(undefined);
  if (memo.current?.list !== history) memo.current = { list: history, skills: skillsAfter(history, memo.current) };
  return memo.current.skills;
}
