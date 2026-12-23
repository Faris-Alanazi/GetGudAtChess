// "Your rapid rating is 930": a rating of his, or "31 of your last 48 games", that stands in no fact of this talk is not said, like
// a move that is not in the facts. Only these two are read, and only where they cannot mean anything else. Percentages are left
// alone: the player file alone has 61 of the 101 there are, so "it stands in the facts" would say nothing about them.
import type { CheckResult } from './check';
import type { CoachSessionRecord } from './session';

/** The numbers of each text on its own (a part of the player file, one result of a tool, a message of his). */
export type KnownNumbers = ReadonlySet<number>[];

const ANY = /(?<![\w.])(?:\d{1,2},\d{3}|\d+)(?![\w,]*\w)/g;
const value = (n: string) => Number(n.replace(',', ''));

export const numbersOf = (texts: string[]): KnownNumbers =>
  texts.flatMap((t) => t.split(/^## /m)).map((t) => new Set([...t.matchAll(ANY)].map((m) => value(m[0]))));

/** Every text of this talk that is a fact: the player file, what the app and he himself wrote, and what the tools answered. */
export function factsSaid(s: CoachSessionRecord): string[] {
  const text = (c: unknown): string[] => (typeof c === 'string' ? [c] : Array.isArray(c) ? c.flatMap((b) => (b.type === 'text' ? [b.text] : b.type === 'tool_result' ? text(b.content) : [])) : []);
  return [s.playerFile ?? '', ...s.messages.filter((m) => m.role === 'user').flatMap((m) => text(m.content))];
}

const MODE = '(?:rapid|blitz|bullet)';
const ABOUT = '(?:(?:about|around|roughly|almost|nearly|close to|just under|just over) )?';
const NOW = '(?:(?:now|still|currently|already|back|only|just|then|once) )?';
const WHEN = '(?: right now| now| at the moment)?';
const NUMBER = '(?:\\d{1,2},\\d{3}|\\d{3,4})(?![\\w%]|[,.]\\d|-)';
const YOU = "\\byou(?:'re|\\u2019re| are| were| stand| stood| started| began)";
/** Where he stands or stood. Only the number that is said to be his rating is read, not what else the sentence counts. */
const HIS = [
  `\\byour (?:\\w+ )?(?:${MODE} )?rating (?:is|was|stands|stood|went|came|rose|fell|dropped|climbed) ${NOW}(?:at |from |up to |down to |to )?${ABOUT}(${NUMBER})(?:(?: \\w+){0,2} to ${ABOUT}(${NUMBER}))?`,
  `\\byour ${MODE} (?:is|was) ${NOW}(?:at )?${ABOUT}(${NUMBER})`,
  `${YOU} ${NOW}(?:at )?${ABOUT}(${NUMBER})(?: \\w+){0,2} in ${MODE}\\b(?:,? (?:and|but) (?:at )?${ABOUT}(${NUMBER}) in ${MODE}\\b)?`,
  `\\b${MODE},? ${YOU} ${NOW}(?:at )?${ABOUT}(${NUMBER})`,
  `^${ABOUT}(${NUMBER}) in ${MODE}${WHEN}(?:,? (?:and|but) ${ABOUT}(${NUMBER}) in ${MODE}${WHEN})?[.!]?$`,
].map((r) => new RegExp(r, 'gid'));
/** Then the number may be a wish, a plan, an example, or somebody else's. */
const NOT_NOW = new RegExp(`\\b(?:${[
  'goal|aim|target|next|step|reach|try|set|first|soon|needs?|would|could|should|will|can|may|might|maybe|perhaps|probably|guess',
  'if|when|until|once|unless|before|by the time|say|imagine|suppose|than|like', 'players?|people|opponents?|everyone|somebody|someone|level',
].join('|')})\\b`, 'i');
/** What is counted, or a distance: no rating. */
const COUNTED = /^\s+(?:(?:\w+ ){0,2}(?:games?|moves?|points?|puzzles?|positions?|seconds?|minutes?|hours?|days?|times|lines?|wins|losses|draws)|higher|lower|more|less|up|down|above|below|ahead|behind|better|worse|away|apart|short|off)\b/i;
const isYear = (n: number) => n >= 2015 && n <= 2039;

function wrongRating(sentence: string, known: KnownNumbers): string | undefined {
  if (NOT_NOW.test(sentence)) return undefined;
  for (const r of HIS) {
    for (const m of sentence.matchAll(r)) {
      for (const [from, to] of m.indices!.slice(1).flatMap((x) => (x ? [x] : []))) {
        const said = sentence.slice(from, to), n = value(said);
        if (n < 100 || isYear(n) || COUNTED.test(sentence.slice(to))) continue;
        const near = new RegExp(`${ABOUT.replace(/\?$/, '')}$`, 'i').test(sentence.slice(0, from)) ? 25 : 0;
        if (!known.some((t) => [...t].some((x) => Math.abs(x - n) <= near))) return said;
      }
    }
  }
  return undefined;
}

/** From this many on nobody has counted them in the rows of an answer. */
const MANY = 21;
/** Of games, puzzles and mistakes there is a count in the facts. Squares, pieces, moves and minutes anybody can count. */
const OF = /(?<![\w.,])(\d{1,4}) (?:out )?of (?:(?:all|your|the|their|those|these|last|latest|newest) ){0,3}(\d{2,4}) (?:(?!of\b)\w+ ){0,2}(?:games|losses|wins|draws|puzzles|positions|mistakes|blunders)\b/gi;

function wrongCount(sentence: string, known: KnownNumbers): string | undefined {
  for (const m of sentence.matchAll(OF)) {
    const x = Number(m[1]), y = Number(m[2]);
    // "1 of 50 games", "40 of 100 games": how often something happens, not a count
    if (y < MANY || y === 100 || x < 2) continue;
    // the rest of them is as true: 66 of 156 were won games, so 90 were not
    if (x > y || !known.some((t) => t.has(y) && (t.has(x) || t.has(y - x)))) return `${x} of ${y}`;
  }
  return undefined;
}

/** Why this sentence cannot be said, or null. */
export function wrongNumber(sentence: string, known: KnownNumbers): string | null {
  const rating = wrongRating(sentence, known);
  if (rating !== undefined) return `The rating ${rating} stands in none of the facts of this talk. Say what the facts say, or that you do not know it.`;
  const count = wrongCount(sentence, known);
  return count ? `"${count}" stands in none of the facts of this talk. Say what the facts say, or leave the number out.` : null;
}

/** For the reader: `first` is what the check of moves and pieces says about the sentence. Made anew when the tools brought new facts. */
export function numberCheck(s: CoachSessionRecord): (sentence: string, first: CheckResult) => CheckResult {
  const known = numbersOf(factsSaid(s));
  return (sentence, first) => {
    const reason = first.ok ? wrongNumber(sentence, known) : null;
    return reason ? { ok: false, reason, mention: 'a number' } : first;
  };
}
