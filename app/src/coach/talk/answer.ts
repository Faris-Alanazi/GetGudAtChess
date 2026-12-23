// His answer to a question of the coach beside a board, given in words: it is read with the same ears as in a lesson, so it counts
// like a move on the board or a press on "Yes, it is safe". Whatever is no answer goes to the coach, and the question stays open.
import type { PieceSymbol, Square } from 'chess.js';
import type { Color } from '../../contracts/types';
import { load } from '../../core/board';
import { hearAnswer } from '../brain/hear/hear';
import { NAME } from '../brain/scene';
import type { talker } from '../brain/talk';
import { sanToWords } from '../protocol';
import { sanIn, type CoachQuestion } from './chat';

export type Answer =
  | { kind: 'move'; uci: string }
  | { kind: 'safe'; yes: boolean }
  /** He gives up, or leaves the question: it is closed, and the coach hears why. */
  | { kind: 'over' }
  /** Heard, but not an answer yet: what the coach says to it. The question stays. piece: what he says next is about that one. */
  | { kind: 'tell'; text: string; piece?: PieceSymbol };

/** Null: something else, for the coach to understand. `piece`: the one he named just before ("the knight", "to f4"). */
export function answerOf(text: string, q: CoachQuestion, talk: ReturnType<typeof talker>, piece?: PieceSymbol): Answer | null {
  const turn: Color = q.fen.split(' ')[1] === 'b' ? 'black' : 'white';
  // a threat is a move of theirs, and he may say "he takes" or "I take" for it
  const me: Color = q.kind === 'threat' ? (turn === 'white' ? 'black' : 'white') : turn;
  const { heard, sure } = hearAnswer(text, q.kind === 'safe' ? 'yesno' : { fen: q.fen, me, ...(q.kind === 'threat' ? { threats: true, bothSides: true } : {}) }, piece);
  if (!sure) return null;
  switch (heard.kind) {
    case 'move': return { kind: 'move', uci: heard.uci };
    case 'guess': return { kind: 'safe', yes: heard.yes };
    case 'which': return { kind: 'tell', text: talk.which() };
    case 'piece': {
      const c = load(q.fen);
      const right = (q.acceptedUci ?? []).map((u) => c?.get(u.slice(0, 2) as Square)?.type);
      const is = !right.length ? 'open' : right.includes(heard.piece) ? 'yes' : 'no';
      return { kind: 'tell', text: talk.piece(NAME[heard.piece], is), ...(is === 'no' ? {} : { piece: heard.piece }) };
    }
    case 'impossible': return { kind: 'tell', text: heard.what ? talk.noSuch(heard.what) : talk.cantPlay(heard.why) };
    case 'do':
      if (heard.what === 'show' || heard.what === 'skip' || heard.what === 'next') return { kind: 'over' };
      if (heard.what === 'wait') return { kind: 'tell', text: talk.wait() };
      return heard.what === 'repeat' ? { kind: 'tell', text: q.question } : null;
    default: return null;
  }
}

const bare = (s: string): string => s.toLowerCase().replace(/\btakes on\b/g, 'takes').replace(/\bcastl(?:e|es|ed)\b/g, 'castling').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ');
/** The coach has said the answer himself: there is nothing left to find. */
export function tellsAnswer(text: string, q: CoachQuestion): boolean {
  const said = ` ${bare(text)} `;
  return q.kind !== 'safe' && (q.acceptedUci ?? []).some((u) => {
    const san = sanIn(q.fen, u);
    return !!san && said.includes(` ${bare(sanToWords(san.replace(/[+#]/g, '')))} `);
  });
}
