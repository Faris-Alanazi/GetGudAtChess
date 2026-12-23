// Which engine settings the games in a window were analysed with. A stronger look marks differently: a deep
// re-check (Stockfish 19 at Maximum) turned six times as many Mistakes into Blunders as Blunders into Mistakes, against
// the quick look (Stockfish 19 Lite at Standard). So when the months compared mix settings, a change can come
// from the engine rather than the player, and the Progress page says so (ui/evaluation/MonthByMonth.tsx).
import type { GameAnalysis, GameRecord } from '../contracts/types';
import { ENGINE_BUILDS } from '../engine/files';
import { budgetsFor, parseStamp, STRENGTH_LABEL } from '../engine/presets';

export interface SettingSpan { label: string; depth: number; games: number; first: number; last: number }

/** The engine and strength of a saved analysis in words, e.g. "Stockfish 19 at Maximum"; the stamp itself when unknown. */
export function settingLabel(stamp: string): string {
  const p = parseStamp(stamp);
  return p ? `${ENGINE_BUILDS[p.engine].label} at ${STRENGTH_LABEL[p.strength]}` : stamp;
}

/** How deep a setting looks, only to tell which of two is deeper: the search size, the full engine counting double. */
function depthOf(stamp: string): number {
  const p = parseStamp(stamp);
  return p ? budgetsFor(p.strength).pass1Nodes * (p.engine === 'full' ? 2 : 1) : 0;
}

/** The settings used by the analysed games played in [from, to), most games first; one entry means no mix. */
export function settingsIn(games: GameRecord[], analyses: Record<string, GameAnalysis>, from: number, to: number): SettingSpan[] {
  const by = new Map<string, SettingSpan>();
  for (const g of games) {
    if (g.playedAt < from || g.playedAt >= to) continue;
    const a = analyses[g.id];
    if (!a?.budgetVersion) continue;
    const label = settingLabel(a.budgetVersion);
    const s = by.get(label) ?? { label, depth: depthOf(a.budgetVersion), games: 0, first: g.playedAt, last: g.playedAt };
    s.games++;
    s.first = Math.min(s.first, g.playedAt);
    s.last = Math.max(s.last, g.playedAt);
    by.set(label, s);
  }
  return [...by.values()].sort((x, y) => y.games - x.games);
}

const EVEN_OUT = '"Re-check all" on the Analyse page evens this out.';

/** One plain sentence when the window mixes settings, else null. */
export function mixNote(spans: SettingSpan[], dateOf: (t: number) => string): string | null {
  if (spans.length < 2) return null;
  const [newer, older] = [...spans].sort((x, y) => y.last - x.last);
  // the usual case: a re-check goes newest first, so from some date on every game has the newer setting
  if (spans.length === 2 && newer.first > older.last && newer.depth !== older.depth) {
    const shallowSide = newer.depth > older.depth ? 'older' : 'newer';
    return `Games from ${dateOf(newer.first)} on were analysed with ${newer.label}, older ones with ${older.label}. `
      + `A deeper look finds more mistakes, so ${shallowSide} months can look a little better than they were. ${EVEN_OUT}`;
  }
  return `These months mix games analysed with different settings (${spans.map((s) => `${s.label}: ${s.games}`).join(', ')}), `
    + `so a change from month to month can come from the engine. ${EVEN_OUT}`;
}
