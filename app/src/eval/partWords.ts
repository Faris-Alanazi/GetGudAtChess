// The sentences of "How good is each part of my game?" and "Is my training working?". One wording for the Progress page and
// for the coach's ready answers (coach/brain/progress.ts).
import type { SpotId } from '../contracts/types';
import { SAFE_QUESTION, askLine } from '../framework/lines';
import { cellText } from './monthWords';
import type { Cost, PartChange, PartNumber, PartOfGame, PartsReport } from './parts';
import { SPOTS } from './spots';

const one = (v: number) => v.toFixed(1);

/** The whole game in one line: "In an average game: 72% accuracy, 1.5 blunders and 1.9 mistakes. The players you face: …" */
export function averageGame({ you, they }: Pick<PartsReport['whole'], 'you' | 'they'>): string {
  const of = (h: PartsReport['whole']['you'], first: boolean) =>
    `${h.accuracy === null ? '–' : Math.round(h.accuracy)}%${first ? ' accuracy' : ''}, ${one(h.mistakesPerGame.blunder)}${first ? ' blunders' : ''} and ${one(h.mistakesPerGame.mistake)}${first ? ' mistakes' : ''}`;
  return `In an average game: ${of(you, true)}.${they ? ` The players you face: ${of(they, false)}.` : ''}`;
}

type Leak = { leak: { n: number; share: number } };
const count = (c: Leak) => `${c.leak.n} time${c.leak.n === 1 ? '' : 's'}`;

/** What a kind of mistake did to him, in one line: "It decided 19 lost games in the last 3 months". */
export const whatItDid = (c: Leak & Pick<Cost, 'decided'>, games: number): string =>
  (c.decided ? `It decided ${c.decided} lost game${c.decided === 1 ? '' : 's'} in the last 3 months` : `${count(c)} in your latest ${games} games`);

/** Its part of all the winning chance he loses. */
export const share = (c: Leak): string => (c.leak.share < 1 ? 'under 1%' : `${Math.round(c.leak.share)}%`);

/** How often it comes up and what it takes: only blitz and rapid games count, so the sentence names them. */
export const often = (c: Leak, games: number): string =>
  `${count(c)} in your latest ${games} blitz and rapid games. That is ${share(c)} of all the winning chance your mistakes gave away.`;

/**
 * The one closed row for the parts that have no word of their own: "The other 8 parts", "About like the players you face".
 * `all`: how many parts there are.
 */
export function quietRow(quiet: Pick<PartOfGame, 'state'>[], all: number, compared: boolean): { title: string; sub: string } {
  const same = quiet.filter((p) => p.state === 'same').length;
  return {
    title: quiet.length === all ? `All ${all} parts` : `The other ${quiet.length} parts`,
    sub: !compared ? 'Not compared yet'
      : same === quiet.length ? 'About like the players you face'
        : same ? 'About like the players you face, or too few games to say' : 'Too few games to say',
  };
}

/** Most of these parts have too few games to be judged. */
export const mostlyUnknown = (parts: Pick<PartOfGame, 'state'>[]): boolean => parts.filter((p) => p.state === 'unknown').length * 2 > parts.length;
/** When no part is clearly better than theirs: why. */
export const nothingWell = (parts: Pick<PartOfGame, 'state'>[]): string =>
  (mostlyUnknown(parts) ? 'Too few games to say yet.' : 'Nothing stands out yet. You play most parts of the game like the players you face.');

/** What a number means, where its name does not say it already. */
export const explain = (id: string): string | null =>
  (id.endsWith('_accuracy') ? 'Accuracy says how good your moves are on average, from 0 to 100, close to the number chess.com gives.' : null);

/** For the middle of a sentence: "losses on the clock". */
export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
export const monthWord = (m: PartChange['month']): string => new Date(m.from).toLocaleDateString(undefined, { month: 'long' });

/** What changed: "losses on the clock 29% in rapid, 6% before". */
export const changeWords = ({ speed, item }: PartChange): string =>
  `${lower(item.name)} ${cellText(item.to, item.unit)} in ${speed}, ${cellText(item.from, item.unit)} before`;
/** A real change of the latest month: "Worse in December: losses on the clock 29% in rapid, 6% before." */
export const changeLine = (c: PartChange): string => `${c.item.verdict === 'better' ? 'Better' : 'Worse'} in ${monthWord(c.month)}: ${changeWords(c)}.`;

/** The number of a row as a person says it, his first: "Your opening moves are 73% accurate, theirs 67%." */
const SAID: Record<string, [you: (n: string) => string, they: (n: string) => string]> = {
  opening_accuracy: [(n) => `Your opening moves are ${n} accurate`, (n) => `theirs ${n}`],
  middlegame_accuracy: [(n) => `Your moves in the middle game are ${n} accurate`, (n) => `theirs ${n}`],
  endgame_accuracy: [(n) => `Your moves in the endgame are ${n} accurate`, (n) => `theirs ${n}`],
  safety: [(n) => `${n} of your moves keep your pieces safe`, (n) => `${n} of theirs do`],
  threat_awareness: [(n) => `You stop ${n} of their threats`, (n) => `they stop ${n} of yours`],
  punishing_mistakes: [(n) => `You use ${n} of their mistakes`, (n) => `they use ${n} of yours`],
  king_own: [(n) => `In ${n} of your games they never had a checkmate`, (n) => `in ${n} you never had one`],
  first_mistake: [(n) => `In ${n} of your games they make the first big mistake, not you`, () => ''],
  converting: [(n) => `You win ${n} of the games where you are clearly ahead`, (n) => `they win ${n}`],
  defending: [(n) => `You save ${n} of the games where you are clearly behind`, (n) => `they save ${n}`],
  time_trouble: [(n) => `Your clock never got very low in ${n} of your games`, (n) => `theirs in ${n}`],
  after_mistake: [(n) => `You play on without a second mistake ${n} of the time`, (n) => `they do ${n} of the time`],
};
export function numberLine(n: Pick<PartNumber, 'id' | 'what' | 'you' | 'they'>): string {
  const pct = (v: number) => `${Math.round(v)}%`;
  const [mine, theirs] = SAID[n.id] ?? [(v: string) => `${n.what}: you ${v}`, (v: string) => `the players you face ${v}`];
  const they = n.they === null ? '' : theirs(pct(n.they));
  return `${mine(n.you === null ? '–' : pct(n.you))}${they && `, ${they}`}.`;
}

/** What to ask himself in every game against a kind of mistake: the question of the three that would have caught it. */
export const habitFor = (spot: SpotId): string => (SPOTS[spot].shield
  ? `Before you let go of a piece, ask: ${SAFE_QUESTION}`
  : `After each of their moves, ask: ${askLine(SPOTS[spot].line)}`);

/**
 * "Is my training working?" in one sentence. Only a clear change is told: "less often" for what he trained, or "more often";
 * a kind counts as clear when one of the two speeds shows it.
 */
export function workingLine(effects: { name: string; verdict: 'early' | 'new' | 'open' | 'less' | 'more' }[]): string {
  const of = (v: 'less' | 'more') => [...new Set(effects.filter((e) => e.verdict === v).map((e) => e.name))];
  const less = of('less'), more = of('more').filter((n) => !less.includes(n));
  const list = (l: string[]) => (l.length === 1 ? `“${l[0]}” comes up` : `${l.length} of the mistakes you trained come up`);
  if (less.length) return `Yes: ${list(less)} less often now.${more.length ? ` But ${list(more)} more often.` : ''}`;
  if (more.length) return `Not yet: ${list(more)} more often now.`;
  return effects.every((e) => e.verdict === 'early') ? 'Too early to say.' : 'No clear change yet.';
}
