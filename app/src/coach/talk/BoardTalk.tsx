// The talk with the coach beside a board: about a game (the game page) or a position (the analysis board). He sees the board as
// it is now, draws on it while he talks, and a move can be the answer to a question of his.
import { forwardRef, useImperativeHandle } from 'react';
import { Link } from 'react-router-dom';
import type { BoardStateMsg, CoachAction } from '../protocol';
import { useMind } from '../status';
import { Conversation } from './Conversation';
import { useCoachChat } from './useCoachChat';

export interface BoardTalkHandle {
  /** He moved a piece. True: it was his answer to the coach's question, and the board does not play it. */
  ownerMove(fenBefore: string, uci: string): boolean;
}

export const BoardTalk = forwardRef<BoardTalkHandle, {
  mode: 'review' | 'position';
  keep: string;
  daily?: boolean;
  gameId?: string;
  board: BoardStateMsg;
  hello: string;
  /** Questions that fit the board as it is now. */
  questions: string[];
  onAction: (a: CoachAction) => void;
  onGoTo: (ply: number | undefined, fen: string | undefined) => void;
  /** A question of his is open: the page hides what would give the answer away. */
  onQuestion: (open: boolean) => void;
  onClose: () => void;
}>(function BoardTalk({ questions, hello, onClose, ...setup }, ref) {
  const chat = useCoachChat(setup);
  const { off } = useMind();
  useImperativeHandle(ref, () => ({ ownerMove: chat.ownerMove }), [chat.ownerMove]);
  // the questions are a way in: once he has asked something about this position, he goes on in his own words
  const begun = chat.lines.some((l) => l.who === 'you' && l.fen === setup.board.fen);
  return (
    <Conversation
      chat={chat}
      place="panel"
      title="The coach"
      hello={chat.mind === false
        ? <>{off ? 'Claude is switched off, so I can\'t answer questions here' : 'To answer your questions I need a Claude key'}: <Link to={off ? '/settings#coach' : '/settings#keys'} className="text-accent hover:underline">Settings</Link>.</>
        : hello}
      placeholder={chat.lines.length ? 'Ask on…' : 'Ask me anything…'}
      chips={chat.mind === false || begun ? [] : questions.map((q) => ({ label: q, go: () => chat.say(q) }))}
      onClose={onClose}
    />
  );
});
