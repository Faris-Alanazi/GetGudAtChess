// "Tell me more": what a coach says about one kind of mistake, once, in a few sentences: how to see it, and what to do
// next time. One text per weak spot (eval/spots.ts), written for a player who knows the rules and not the theory.
import type { SpotId } from '../../contracts/types';

export const LECTURE: Record<SpotId, string> = {
  'threat.ignored': 'Their last move is a question, and you have to answer it before you do anything of your own. Why did they play that? Look at what that piece attacks now, and at any line it opened behind it. Only when the answer is "nothing" does your own plan get its turn.',
  'safe.mate': 'Nothing matters more than your king. Before every move, look at the checks they have: there are rarely more than two or three. Be extra careful when their queen is close and your king has no free square. One small pawn move in a quiet moment, to give the king a window, saves whole games.',
  'safe.into_take': 'Every square has a price. Before you put a piece somewhere, count: which of theirs can take it there, and which of yours can take back? If their cheapest attacker is worth less than your piece, the counting is over: you lose out, protected or not. Ask it before you let go: who can take me here?',
  'safe.exposed': 'Your piece had a job and you didn\'t notice. Every piece guards something, blocks a line or holds a square. Before you move one, ask: what is it doing where it stands now? If the answer is "it guards my bishop", the bishop needs a new guard first.',
  'safe.fork': 'A fork needs two of your pieces that can be hit from one square. It mostly works because one of them has no protection. So look for the squares where their knight, queen or a pawn could hit two things at once, and keep your pieces guarding each other. A protected piece minds a fork much less.',
  'safe.check': 'A check is the strongest move there is, because you must answer it. Whatever else that move attacks, they get. So after your move, go through every check they have and see what else it hits.',
  'safe.trapped': 'Pieces get trapped when they go far into the other side and the way back closes. Before you go in, find the way out: name two squares your piece can go back to. If you can\'t, it is a one-way trip.',
  'safe.guard_taken': 'A piece with one guard is only as safe as that guard. If they can take the guard, the piece falls too. When something of yours stands on a single guard, look at what attacks the guard.',
  'safe.pawn_through': 'A pawn with no pawn of yours in its way gets more dangerous with every step. Count: how many moves does it need, and how many does your king or rook need to stop it? If you would be one move late, stop it now and do the rest afterwards.',
  'safe.later': 'This one was hard to see: it only shows after a few moves. More calculating is not the cure. Fewer loose ends are: pieces nobody guards, a king without its pawns, a piece that cannot move because something bigger stands behind it. That is where long tricks come from.',
  'chance.mate': 'When their king is open, look at every check first, even the ones that look silly. Follow each one for two moves. A checkmate is nearly always a check, an answer, and another check.',
  'chance.free_piece': 'Every time they move, something stops being guarded. Look over their pieces once before you think about your own plan: which one stands alone? What nobody guards is free the moment you can reach it.',
  'chance.trade': 'When what you want to take is guarded, don\'t stop there. Count the whole trade: what do I take, what do they take back, what do I take then? If your cheapest piece goes first, it often pays.',
  'chance.fork': 'Look for two targets: the king, the queen, a rook, or anything nobody guards. Then ask: is there one square that hits both? Knights and queens do it best. If you see two targets, always spend five more seconds.',
  'chance.check': 'A check that hits something else as well wins it, because the king has to be saved first. So when you go through your checks, look at what the checking piece attacks besides the king.',
  'chance.attack': 'Not every win starts by taking. If one of their pieces has few squares left, attack it with something cheaper. If it can\'t run, it is yours.',
  'chance.wrong_piece': 'You saw that you could take, and that is the hard part. Now ask which piece should do it: which one leaves the rest standing better, and what can they take back? Two seconds more, and it is the right one.',
  'chance.later': 'The win was there, but a few moves deep. You don\'t have to see all of it. Look at checks, takes and attacks one move further than you usually do, and stop where it goes quiet.',
  'better.opening': 'The opening doesn\'t need clever moves. Bring out your pieces, make your king safe, hold the centre. Moving the same piece twice or pushing a pawn at the edge costs time, and time is what they use.',
  'better.endgame': 'In the endgame your king is a fighter: walk it to the middle. Push the pawn that has nobody in front of it, and put your rook behind it. Small moves decide here, so use the time you have.',
  'better.winning': 'When you are winning, make the game simple. Trade pieces, keep your pawns, and before each move ask: what is their last hope? Then take it away. Nothing has to be beautiful.',
  'better.calm': 'Nothing was hanging and nothing could be won. In positions like this, find your worst piece and give it a better square. That one question is right most of the time.',
};
