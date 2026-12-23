// The names the course shows: the same book as the review page (public/openings/book.json, built from
// openings-src/*.tsv by scripts/build-openings.mjs), so a position has one name everywhere in the app.
import { followBook, type Book } from '../core/openings';
import { fork } from './groups';
import type { CourseNode, OpeningTree } from './tree';
import { playOut } from './walk';

/** "Caro-Kann Defense: Advance Variation" as its family and its variation ('' when there is none). */
export interface OpeningName { family: string; variation: string }

export function splitName(full: string | undefined): OpeningName | null {
  if (!full) return null;
  const i = full.indexOf(': ');
  return i < 0 ? { family: full, variation: '' } : { family: full.slice(0, i), variation: full.slice(i + 2) };
}

/**
 * The name of the position after each move (`fensAfter[i]` is the position after move i + 1). What the book adds as a
 * remark is left out: "Rare Defenses" stands beside the most played move of the King's Indian, "with a5" beside a5.
 */
export function namesAlong(book: Book, fensAfter: string[]): (string | undefined)[] {
  return followBook(book, fensAfter).map((b) => b.name?.replace(/, (Rare|with) .*$/, ''));
}

/** The name of every node of a tree (the start has none). */
export function treeNames(book: Book, tree: OpeningTree): Map<CourseNode, string | undefined> {
  const out = new Map<CourseNode, string | undefined>([[tree.root, undefined]]);
  const walk = (n: CourseNode, fens: string[]) => {
    for (const c of n.children) {
      const f = [...fens, c.fen];
      out.set(c, namesAlong(book, f).at(-1));
      walk(c, f);
    }
  };
  walk(tree.root, []);
  return out;
}

/**
 * What the name of the position adds to the opening's own, for the header ("Caro-Kann · Advance Variation"): the
 * variation, nothing for the opening's own name, or the whole name when the moves left the opening. `own`: the name of
 * the position where the opening starts ("Caro-Kann Defense: Advance Variation" for the Caro-Kann Advance).
 */
export function nameAfter(name: string | undefined, title: string, own: string | undefined): string {
  const n = splitName(name);
  if (!n || name === own) return '';
  if (own && (name!.startsWith(`${own}, `) || name!.startsWith(`${own}: `))) return name!.slice(own.length + 2);
  if (n.family.startsWith(title)) return n.variation;
  return n.variation && n.family === splitName(own)?.family ? n.variation : name!;
}

/** An opening inside a sentence: "the Slav", or "what to play against the Scandinavian". */
export const openingInWords = (title: string): string => (/^Against /.test(title) ? `what to play a${title.slice(1)}` : `the ${title}`);

/**
 * What a name adds to the one before it, in a word or two: "Advance" for "Caro-Kann Defense: Advance Variation"
 * after "Caro-Kann Defense", "Slav" for a new family. '' when the name did not change.
 */
export function nameTag(name: string | undefined, before: string | undefined): string {
  if (!name || name === before) return '';
  const now = splitName(name)!;
  const was = splitName(before);
  let rest: string;
  if (before && (name.startsWith(`${before}, `) || name.startsWith(`${before}: `))) rest = name.slice(before.length + 2);
  else if (!was || was.family !== now.family) rest = now.family;
  else rest = now.variation || now.family;
  return rest.split(', ')[0].replace(/ (Variation|Defense|Opening|Game|System)$/, '');
}

/**
 * What a group of lines is called, by the reply that starts it: what that reply adds to the name ("Exchange"), else
 * what all the replies up to it add to the opening's ("London" for 2.Bf4 3.e3). '' when they add nothing.
 */
export function wayName(names: ReadonlyMap<CourseNode, string | undefined>, tree: OpeningTree, head: CourseNode): string {
  const name = names.get(fork(head));
  return nameTag(name, head.parent ? names.get(head.parent) : undefined) || nameTag(name, names.get(fork(tree.root)));
}

/** What a first move is called, short: "Sicilian" for 1.e4 c5, "Queen's Pawn" for 1.d4. '' when it has no name. */
export function shortName(book: Book, sans: string[]): string {
  const name = splitName(namesAlong(book, playOut(sans).map((s) => s.fen)).at(-1))?.family ?? '';
  return name.replace(/ (Defense|Opening|Game|Attack)$/, '');
}
