// What the coach is told about a game that is going on right now: how it began, what was played or taken back since his last
// message, the bot's last move and what it attacks, and how he stands. His own chances are not in it (playSecret.ts).
import type { Color, ParsedGame } from '../../src/contracts/types';
import type { PlayContext } from '../../src/coach/protocol';
import { notationToWords, sanToWords } from '../../src/coach/protocol';
import { NAME } from '../../src/coach/brain/scene';
import { load } from '../../src/core/board';
import { pictureOf, pictureWords } from '../../src/core/vision';
import { namesAlong } from '../../src/course/names';
import { serverBook } from './book';
import { playLine } from './check';
import { moveList } from './game';

type Moves = ParsedGame['moves'];

export function gameNote(p: PlayContext, moves: Moves): string {
  const him = p.playerColor === 'white' ? 'White' : 'Black';
  return `[Game] The player sits in this game right now, as ${him}, against the bot (level ${p.level}). "They" is the bot.\n${moves.length ? `Moves so far: ${moveList(moves)}` : 'No move has been played yet.'}`;
}

/** What happened on the board since he last wrote: "and now?" is about that. */
export function sinceNote(before: readonly string[], p: PlayContext, moves: Moves): string {
  let same = 0;
  while (same < before.length && before[same] === p.moves[same]) same++;
  const old = playLine(p.startFen, [...before]);
  const back = old.ok ? old.moves.slice(same).map((m) => m.san) : [];
  const now = moves.slice(same);
  if (!back.length && !now.length) return '[Since the player\'s last message] Nothing was played.';
  return `[Since the player's last message] ${[back.length ? `Taken back: ${back.join(' ')}.` : '', now.length ? `Played: ${moveList(now)}.` : ''].filter(Boolean).join(' ')}`;
}

export function openingNote(moves: Moves): string {
  const book = serverBook();
  const name = book ? namesAlong(book, moves.map((m) => m.fenAfter)).at(-1) : undefined;
  return name ? `Opening: ${name}.` : '';
}

type OneMove = Moves[number];
/** What the bot's move does to his side, said to him: what it attacks, and what it left there without a protector. */
function doesTo(him: Color, m: OneMove): string {
  const after = load(m.fenAfter), picture = pictureOf(m.fenBefore, m.uci);
  const sees = picture ? pictureWords(picture, him).filter((l) => l.look !== 'danger' && after?.get(l.square as never)?.color === him[0]) : [];
  return sees.length ? `Said to the player: ${sees.map((l) => notationToWords(l.text)).join(' ')}` : 'It attacks nothing of the player\'s.';
}

/** The last move of each side, with the position it was played in: "was that ok?", "what does he want?" */
export function lastMovesNote(p: PlayContext, moves: Moves): string {
  const row = (m: OneMove): string => [
    `${m.color === p.playerColor ? 'The player\'s' : 'The bot\'s'} last move: ${m.san} (${sanToWords(m.san)}), from ${m.uci.slice(0, 2)}.${m === moves.at(-1) && m.color !== p.playerColor ? ` ${doesTo(p.playerColor, m)}` : ''}`,
    `The position before it: ${m.fenBefore}`,
  ].join('\n');
  return moves.slice(-2).reverse().map(row).join('\n');
}

/** `fen`: with him to move. Which of his pieces can do little: "which one stands badly?" */
export function roomNote(fen: string): string {
  const c = load(fen);
  if (!c) return '';
  const pieces = c.board().flat().filter((x) => x && x.color === c.turn() && 'nbrq'.includes(x.type));
  const rows = pieces.map((x) => `${NAME[x!.type]} ${x!.square} ${c.moves({ square: x!.square }).length}`);
  return rows.length ? `To how many squares the player's pieces can go: ${rows.join(', ')}.` : '';
}

/** How a game ended; empty while it goes on. */
export function overNote(fen: string, p: PlayContext): string {
  const c = load(fen);
  if (!c?.isGameOver()) return '';
  const mated = c.turn() === 'w' ? 'white' : 'black';
  return `[The game is over] ${c.isCheckmate() ? `Checkmate: the ${mated === p.playerColor ? 'bot' : 'player'} won.` : c.isStalemate() ? 'Stalemate: a draw.' : 'A draw.'}`;
}
