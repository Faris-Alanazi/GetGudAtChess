// "Still counting: n games to go." at the top of the Progress pages, while saved games wait to be counted again with
// the current rules. Until then some numbers still mix the old and the new count. Nothing once every game is counted.
import { useMemo } from 'react';
import { spotsWaiting } from '../../eval';
import { useApp } from '../../store/useApp';
import { stillCountingText } from './counting';

export function StillCounting() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const text = useMemo(() => stillCountingText(spotsWaiting(games, analyses)), [games, analyses]);
  if (!text) return null;
  return <p role="status" className="text-sm text-muted tabular">{text}</p>;
}
