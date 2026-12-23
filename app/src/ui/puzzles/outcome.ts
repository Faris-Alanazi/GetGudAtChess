// How a line ends for him, in one or two short sentences: what is traded, what he wins or gives for it, a new queen,
// checkmate. It counts what is left after the trades ("Queens are traded. You get a knight for a bishop."), so nobody has
// to add up a list of takes. Pure facts of the line, no judgement.
import type { LineFacts } from '../../rush/run';

/** The pieces, the most valuable first, and what each is worth in pawns. */
const WORTH = { queen: 9, rook: 5, bishop: 3, knight: 3, pawn: 1 } as const;
const PIECES = Object.keys(WORTH) as (keyof typeof WORTH)[];
const NUMBER = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

const worth = (pieces: string[]) => pieces.reduce((t, p) => t + (WORTH[p as keyof typeof WORTH] ?? 0), 0);
const inOrder = (pieces: Iterable<string>) => { const all = [...pieces]; return PIECES.filter((p) => all.includes(p)); };
const join = (words: string[]) => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** "a queen and two pawns", "a new queen and a rook". */
function list(pieces: string[], made: string[] = []): string {
  const some = (of: string[], word: string) => inOrder(of).map((p) => {
    const n = of.filter((x) => x === p).length;
    return `${NUMBER[n] ?? n} ${word}${p}${n > 1 ? 's' : ''}`;
  });
  return join([...some(made, 'new '), ...some(pieces, '')]);
}

/** What the line brings him, in pawns; a pawn that becomes a queen is no pawn any more. */
export const netWorth = (f: LineFacts): number => worth(f.youTake) + worth(f.youPromote) - f.youPromote.length - worth(f.theyTake);

/** `worse`: the word when he comes out behind: he gives something for a good reason, or he loses it by a bad move. */
export function outcomeWords(f: LineFacts, worse: 'give' | 'lose' = 'give'): string {
  const mine = [...f.youTake];
  const made = [...f.youPromote];
  const theirs: string[] = [];
  const traded = new Set<string>();
  const without = (from: string[], p: string) => from.splice(from.indexOf(p), 1);
  for (const p of f.theyTake) {
    if (mine.includes(p)) { without(mine, p); traded.add(p); }
    // his new queen was taken again: what he gave is the pawn
    else if (made.includes(p)) { without(made, p); theirs.push('pawn'); }
    else theirs.push(p);
  }
  const ahead = netWorth(f) >= 0;

  if (f.mate) {
    const given = ahead ? undefined : inOrder(theirs).find((p) => p !== 'pawn');
    return given ? `You give up ${given === 'queen' ? 'your queen' : `a ${given}`}, and it ends in checkmate.` : 'It ends in checkmate.';
  }

  let end = '';
  if (!theirs.length && !mine.length && made.length === 1) end = `Your pawn becomes a ${made[0]}.`;
  else if (!theirs.length && mine.length && !made.length) end = `You win ${list(mine)}.`;
  else if (!theirs.length && made.length) end = `You get ${list(mine, made)}.`;
  else if (theirs.length && !mine.length && !made.length) end = `You ${worse === 'lose' ? 'lose' : 'give up'} ${list(theirs)}.`;
  else if (theirs.length) end = ahead ? `You get ${list(mine, made)} for ${list(theirs)}.` : `You ${worse} ${list(theirs)} for ${list(mine, made)}.`;

  const pieces = inOrder(traded).filter((p) => p !== 'pawn' || !end);
  const named = pieces.length > 1 ? pieces.filter((p) => p !== 'pawn') : pieces;
  const words = join(named.map((p) => `${p}s`));
  return [words && `${words.charAt(0).toUpperCase()}${words.slice(1)} are traded.`, end].filter(Boolean).join(' ');
}
