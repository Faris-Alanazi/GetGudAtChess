// The report about the parts of his game (eval/parts.ts), counted in small steps after the page has been drawn, so that opening
// Progress never holds the browser. "How good is each part of my game?" and the coach's ready answers share one count.
import { useEffect, useState } from 'react';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import type { Book } from '../../core/openings';
import { keptParts, partsInSteps, type PartsReport } from '../../eval/parts';
import { useApp } from '../../store/useApp';
import { useReadBook } from './useReadBook';

/** A report, and what it was counted from. */
export interface Counted { report: PartsReport; games: GameRecord[]; analyses: Record<string, GameAnalysis>; now: number; book: Book | null }

/** Null until it is counted. When a game comes in, the report before it stays until the new one is there. */
export function useParts(): Counted | null {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const book = useReadBook();
  const [now] = useState(() => Date.now());
  const [counted, setCounted] = useState<Counted | null>(null);
  useEffect(() => {
    if (book === undefined) return;
    const done = (report: PartsReport) => setCounted({ report, games, analyses, now, book });
    const kept = keptParts(games, analyses, now, book);
    if (kept) return done(kept);
    const steps = partsInSteps(games, analyses, now, book);
    let timer = 0;
    const next = () => {
      const s = steps.next();
      if (s.done) done(s.value);
      else timer = window.setTimeout(next);
    };
    timer = window.setTimeout(next, 30);
    return () => window.clearTimeout(timer);
  }, [games, analyses, now, book]);
  return counted;
}
