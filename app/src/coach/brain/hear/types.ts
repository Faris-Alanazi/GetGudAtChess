// What the coach can hear in a lesson, and where the lesson stands when he speaks.
import type { Color } from '../../../contracts/types';
import type { PieceSymbol } from 'chess.js';
import type { LessonMoment } from '../moments';
import type { Mind, Style } from '../talk';
import type { TestAsk } from '../whatIf';
import type { Lead } from './line';

/** Something the coach asked on top of its question. */
export interface Maybe {
  /** "Did you mean one of these?" */
  minds?: Mind[];
  /** "Which one?" */
  moves?: string[];
  /** The board they are played on, when it is not the one of the question: a game that goes on. */
  fen?: string;
  /** "Shall I give you a hint?" */
  hint?: true;
  /** "The king. Where does it go?": what he says next is about that piece. */
  piece?: PieceSymbol;
  /** What he had said. */
  words: string;
}

/** Where the lesson stands when he speaks. */
export interface Ear {
  stage: 'hello' | 'mind' | 'show' | 'find' | 'why' | 'test' | 'end';
  me: Color;
  m?: LessonMoment;
  /** show: a move of theirs he was worried about (else his own next move). */
  fear?: boolean;
  /** show: his own words about what he had in mind. "It" is what he spoke of there. */
  said?: string;
  /** test: what is asked about the move. */
  ask?: TestAsk;
  maybe?: Maybe;
  /** His last words were read as an answer: he can take it back. */
  undo?: boolean;
  /** A game that is being played: with a moment (`m`) it is stopped at his move, without one it goes on. */
  live?: true;
  /** Once the answer is out, and while a game goes on: the board he sees, and where the last move on it went. */
  sees?: { fen: string; last?: string };
}

export type Do = 'start' | 'hint' | 'show' | 'next' | 'repeat' | 'skip' | 'wait' | 'test' | 'more' | 'better' | 'tell' | 'practise' | GameDo;
/** Only in a game that is being played. */
export type GameDo = 'takeBack' | 'keep' | 'resign';
/**
 * What he asks about. try: a move ("what if I play Nd4"). guards: what attacks and protects a square. then: how the game
 * went on. really: "are you sure?". changed: what is different on the test's board.
 */
export type About = 'try' | 'better' | 'why' | 'standing' | 'theirs' | 'mine' | 'clock' | 'often' | 'then' | 'guards' | 'word' | 'opening' | 'rival' | 'left' | 'mouse' | 'turn' | 'really' | 'changed' | 'result' | 'colour' | 'other';
export type Social = 'thanks' | 'hello' | 'ok' | 'sorry' | 'laugh' | 'bye';

export type Heard =
  /** uci: his next move, or theirs that he feared. reply: their answer he says he did not see. then: what he wants right after it. */
  | { kind: 'mind'; mind: Mind; uci?: string; reply?: string; then?: 'show' | 'hint' | 'skip' }
  | { kind: 'move'; uci: string }
  | { kind: 'which'; moves: string[] }
  | { kind: 'piece'; piece: PieceSymbol }
  /** No such move there. what: he spoke of a check or a checkmate, and there is none. why: what forbids it, said to him. */
  | { kind: 'impossible'; what?: 'check' | 'mate'; why?: string }
  | { kind: 'guess'; yes: boolean }
  | { kind: 'unsure' }
  | { kind: 'do'; what: Do }
  /** rest: what he asks in the same breath. */
  | { kind: 'style'; style: Style; rest?: string }
  /** Not what he meant. rest: what he says he meant, when he says it at once. */
  | { kind: 'notThat'; rest: string }
  /** try: the move and the board it is played on; lead: the moves he names before it, or their answer, played first. */
  | { kind: 'ask'; about: About; uci?: string; fen?: string; lead?: Lead; word?: string; square?: string }
  | { kind: 'social'; what: Social }
  | { kind: 'lost' };

/** sure: the rules can act on it. Else it is only the best guess: for the coach's AI, or for "Did you mean…?". */
export interface Hearing { heard: Heard; sure: boolean }

export const sure = (heard: Heard): Hearing => ({ heard, sure: true });
export const guess = (heard: Heard): Hearing => ({ heard, sure: false });
export const count = (t: string): number => (t ? t.split(' ').length : 0);
/** One stretch of what he said, as plain words, and the word it was joined with. */
export interface Part { t: string; lead: string }
