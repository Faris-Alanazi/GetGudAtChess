// Which moves of the player's does a sentence of the coach say? In any of the ways a coach says one: "Nxd4", "take the knight on
// d4", "your knight can go to f5", "just castle", "take back". Used while a better move is still his to find. What they do on the
// same squares is something else: "they took on d4" says nothing about his moves.
import type { Move } from 'chess.js';
import { notationToWords } from '../../src/coach/protocol';
import { load, moveToUci } from '../../src/core/board';
import { NAME } from '../../src/coach/brain/scene';

/** Their last move, to know what "take back" means. */
export interface LastMove { to: string; took: boolean }

/** One thing is said at a time: who does it is looked for in the same part of the sentence. */
const PARTS = /[,;:.?!()–]|\b(?:so|but|because|while|if|when|then|and)\b/;
const WHO = /\b(they|them|their|theirs|the bot|the computer|opponent|black|white|you|your|yours|we|our|i|my)\b/g;
const THEIRS = /^(they|them|their|theirs|the bot|the computer|opponent)$/;

const TAKE = '(?:re)?(?:tak(?:e|es|ing)|captur(?:e|es|ing))';
const TRADE = '(?:trad|swap|exchang)\\w*';
const PIECES = '(?:pawn|knight|bishop|rook|queen|king)';
const GO = '(?:play|plays|playing|played|push|pushes|pushing|try|trying|consider|choose|pick|start with|go|goes|going|jump|jumps|jumping|move|moves|moving|move is|move was)';
/** What comes before a square that is a pawn move: "with h3", "a quiet move like h3". */
const BY = '(?:with|like|after|before|by|for|about|prefer)';

/** How surely the words mean this piece: it is named, the square alone is a pawn move, or anything that goes there fits. */
type Sure = 3 | 2 | 1;
interface Pattern { re: RegExp; sure: Sure; theirs?: true }

/** What the words around a move look like; `theirs`: said of their piece, which the move takes. */
function patternsOf(m: Move, last?: LastMove): Pattern[] {
  const piece = NAME[m.piece], to = m.to;
  const p = (sure: Sure, s: string): Pattern => ({ re: new RegExp(s), sure });
  if (m.isKingsideCastle() || m.isQueensideCastle()) return [p(3, '\\bcastl(e|es|ing)\\b')];
  const out: Pattern[] = [
    p(3, `\\b${piece}\\b(?:(?!\\b${PIECES}\\b)[^.;]){0,30}\\b(?:to|into|${TAKE}(?: on)?) (?:the \\w+ on )?${to}\\b`),
    p(3, `\\b${m.from} (?:to|takes|takes on) ${to}\\b`),
    p(1, `\\b${GO} (?:it |the \\w+ |your \\w+ |a \\w+ )?(?:to |on |into |in on )?${to}\\b`),
  ];
  if (!m.captured) {
    // nobody stands there yet: "a knight on f5" is where it would go
    out.push(p(3, `\\b${piece} (?:\\w+ ){0,3}?(?:on )?${to}\\b(?<!\\b(?:from|at|guards|protects|attacks|covers|sees) ${to})`));
    if (m.piece === 'p') out.push(
      p(2, `^\\s*(?:move \\d+ )?${to}(?: (?:is|was|would|looks|works|wins|gives|makes|first|now|here|next|stops|opens)\\b|\\s*$)`),
      p(2, `\\bmove \\d+\\s*${to}\\b`),
      p(2, `\\b(?:${GO}|${BY}|i like|i would like) ${to}\\b(?! (?:square|${PIECES}))`),
      p(2, `\\b(?:${GO}|advanc\\w*) (?:the |your )${m.from[0]}[- ]?pawn\\b`),
    );
  } else {
    const victim = NAME[m.captured];
    out.push(
      p(1, `\\b(?:${TAKE}|${TRADE})\\b[^.;]{0,40}\\b${to}\\b`),
      p(1, `\\b${TAKE} (?:the|their|that|this) (?:\\w+ )?${victim}\\b(?! on [a-h][1-8])`),
      p(1, `\\b${TAKE} (?:it )?with (?:the|your) ${piece}\\b`),
      { ...p(1, `\\b(?:${victim}\\b[^.;]{0,12} )?${to}\\b[^.;]{0,20}\\bbe (?:\\w+ )?(?:taken|captured)\\b`), theirs: true },
    );
    if (last?.took && last.to === to) out.push(p(1, `\\b${TAKE} (?:it |that )?back\\b|\\brecaptur\\w*`));
  }
  if (m.promotion) out.push(p(3, '\\bpromot\\w*|\\b(?:a|the|your) (?:new|second) (?:queen|rook|bishop|knight)\\b'));
  return out;
}

/** Whose move the words before it speak of: the nearest one named, and the player's when nobody is. "Stop their bishop with h3" is his. */
function his(before: string, mover: 'w' | 'b', words: string): boolean {
  const named = [...before.matchAll(WHO)].map((x) => x[1]).filter((x) => !(x === 'their' && words.startsWith('with ')));
  const who = named.at(-1);
  if (who === 'white' || who === 'black') return (who === 'white') === (mover === 'w');
  return !who || !THEIRS.test(who);
}

/** Every move of the side to move that a sentence says (UCI). A pawn that becomes a queen stands for the other pieces too. */
export function movesSaid(sentence: string, fen: string, last?: LastMove): string[] {
  const moves = (load(fen)?.moves({ verbose: true }) ?? []).filter((m) => !m.promotion || m.promotion === 'q');
  const patterns = moves.map((m) => ({ m, all: patternsOf(m, last) }));
  const out = new Set<string>();
  for (const part of notationToWords(sentence).toLowerCase().split(PARTS)) {
    const found = patterns.flatMap(({ m, all }) => {
      const sure = all.flatMap(({ re, sure, theirs }) => {
        const at = re.exec(part);
        return at && (theirs || his(part.slice(0, at.index), m.color, at[0])) ? [sure] : [];
      });
      return sure.length ? [{ m, sure: Math.max(...sure) }] : [];
    });
    // "the knight takes on d4" is the knight's move only, "with d4" the pawn's
    const withIt = new RegExp(`\\bwith (?:the|your) (${PIECES})\\b`).exec(part)?.[1];
    for (const { m, sure } of found) {
      const rest = found.filter((x) => x.m.to === m.to);
      const fits = sure === Math.max(...rest.map((x) => x.sure));
      const named = !withIt || NAME[m.piece] === withIt || !rest.some((x) => NAME[x.m.piece] === withIt);
      if (fits && named) out.add(moveToUci(m));
    }
  }
  return [...out];
}

export const saysMove = (sentence: string, fen: string, uci: string, last?: LastMove): boolean => movesSaid(sentence, fen, last).includes(uci);
