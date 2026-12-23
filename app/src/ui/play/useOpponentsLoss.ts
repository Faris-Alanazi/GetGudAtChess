// How well the people the player meets play, from the games on this computer (eval/botMatch.ts): it names the bot's levels.
import { useMemo } from 'react';
import { opponentsLoss } from '../../eval';
import { useApp } from '../../store/useApp';

export function useOpponentsLoss(): number | null {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  return useMemo(() => opponentsLoss(games, analyses), [games, analyses]);
}
