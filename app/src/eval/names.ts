import type { LeakCause, TacticTag } from '../contracts/types';

export const LEAK_NAMES: Record<LeakCause, { name: string; help: string }> = {
  allowed_mate: { name: 'Letting yourself get checkmated', help: 'Moves that let the other player checkmate you. Fewer is better.' },
  hung_piece: { name: 'Leaving pieces unprotected', help: 'Moves that left a piece free to take. Fewer is better.' },
  walked_into_tactic: { name: 'Walking into a trick', help: 'Moves that let the other player win something with a trick like a fork or a pin. Fewer is better.' },
  missed_threat: { name: 'Missing what they threatened', help: 'Times the other player threatened something and you did not stop it. Fewer is better.' },
  missed_shot: { name: 'Missing a winning move', help: 'Times you had a clear winning move and played something else. Fewer is better.' },
  endgame_technique: { name: 'Endgame slips', help: 'Mistakes when only a few pieces were left on the board. Fewer is better.' },
  opening_slip: { name: 'Opening slips', help: 'Mistakes in the first moves of the game. Fewer is better.' },
  conversion_slip: { name: 'Letting a winning game slip', help: 'Mistakes that threw away a game you were winning. Fewer is better.' },
  quiet_mistake: { name: 'Quiet mistakes', help: 'Weaker moves in calm positions, with no trick involved. Fewer is better.' },
};

export const TAG_NAMES: Record<TacticTag, string> = {
  fork: 'Fork (one piece attacks two)',
  pin: 'Pin',
  skewer: 'Skewer',
  discovered_attack: 'Discovered attack',
  hanging_piece: 'Free piece',
  removing_defender: 'Removing the defender',
  trapped_piece: 'Trapped piece',
  double_check: 'Double check',
  back_rank_mate: 'Back-rank checkmate',
  mate_in_1: 'Checkmate in 1',
  mate_in_2: 'Checkmate in 2',
  mate_in_3: 'Checkmate in 3',
  promotion: 'Pawn becomes a queen',
  unclear: 'Other',
};

export const UMBRELLA_NAMES: Record<string, string> = {
  phases: 'Stages of the game',
  tactics: 'Tricks and safety',
  king: 'King safety',
  advantage: 'Winning and saving games',
  clock: 'Using your clock',
  mindset: 'Mindset',
};

/** Every skill is "higher is better", and its name says what is good, so the name and the number never disagree. */
export const SKILL_NAMES: Record<string, { name: string; help: string }> = {
  // phases
  opening_result: { name: 'How the opening goes', help: 'Your winning chance after move 12, out of 100.' },
  opening_accuracy: { name: 'Opening accuracy', help: 'The average quality of your moves in the opening of each game, on a 0 to 100 scale tuned to read close to chess.com\'s number, averaged over your games.' },
  opening_habits: { name: 'Good opening habits', help: 'Games where you brought out 3 or more knights and bishops and castled by move 12.' },
  first_move_white: { name: 'Same first move as White', help: 'Of your last White games (up to 50), how many began with your usual first move. Your plan is one way to start as White.' },
  middlegame_accuracy: { name: 'Middle game accuracy', help: 'The average quality of your moves in the middle of each game, on a 0 to 100 scale tuned to read close to chess.com\'s number, averaged over your games.' },
  middlegame_clean: { name: 'Middle game: moves without a mistake', help: 'Of your moves in the middle of the game, how many were not a clear mistake.' },
  endgame_accuracy: { name: 'Endgame accuracy', help: 'The average quality of your moves with few pieces left in each game, on a 0 to 100 scale tuned to read close to chess.com\'s number, averaged over your games.' },
  endgame_clean: { name: 'Endgame: moves without a mistake', help: 'Of your moves with few pieces left, how many were not a clear mistake.' },
  endgame_results: { name: 'Winning good endgames', help: 'Games you won after reaching the endgame with a good winning chance.' },
  stalemate_free: { name: 'Winning without a stalemate accident', help: 'Of the games where you were clearly winning, how many did not end in an accidental stalemate (a draw).' },
  // tactics
  safety: { name: 'Not giving pieces away', help: 'How many of your moves kept your pieces and king safe.' },
  threat_awareness: { name: 'Seeing their threats', help: 'Times the other player threatened something and you dealt with it.' },
  spotting_chances: { name: 'Spotting winning moves', help: 'Times you found the one clearly winning move when there was one.' },
  punishing_mistakes: { name: 'Punishing their mistakes', help: 'Times you took advantage when the other player made a mistake.' },
  checkmating: { name: 'Finding checkmates', help: 'Checkmates in 1 to 3 moves that you found, out of all you could have played.' },
  forcing_scan: { name: 'Finding the best check or take', help: 'When the best move gave check or took something, how often you found it or something almost as good.' },
  not_rushed: { name: 'Not rushing into mistakes', help: 'Of your mistakes, how many came after 3 seconds of thought or more. High means few of your mistakes come from moving too fast.' },
  // king
  king_own: { name: 'Keeping your king safe', help: 'Games where you never let the other player have a checkmate.' },
  castling: { name: 'Castling early', help: 'Games where you castled by move 12.' },
  // advantage
  converting: { name: 'Winning won games', help: 'Games you won after being clearly ahead.' },
  defending: { name: 'Saving bad games', help: 'Games you did not lose after being clearly behind.' },
  first_mistake: { name: 'Who slipped first', help: 'Games where the other player made the first big mistake, not you.' },
  // clock
  time_trouble: { name: 'Staying out of time trouble', help: 'Games where your clock never got very low.' },
  not_flagged: { name: 'Not losing on time', help: 'Of your losses, how many were not because your clock ran out.' },
  pace: { name: 'Time left at move 20', help: 'How much of your starting time you still had at move 20.' },
  took_time: { name: 'Taking time at key moments', help: 'Key moments (chances, threats and your mistakes) where you took 3 seconds or more.' },
  short_time_clean: { name: 'Short of time: moves without a mistake', help: 'Of your moves played with little time left, how many were not a clear mistake.' },
  // mindset
  tilt: { name: 'Playing after a loss', help: 'Your score in games started within 30 minutes of a loss.' },
  session_length: { name: 'Long sittings', help: 'Your score from the 4th game onward in one sitting.' },
  steady_play: { name: 'Steady play', help: 'Games within 10 accuracy points of your usual game.' },
  after_mistake: { name: 'Bouncing back after a mistake', help: 'Of your mistakes, how many were not followed by another one within your next 3 moves.' },
  vs_strength: { name: 'Against equal players', help: 'Your score against players within 100 points of your rating.' },
};

/** What the number of a skill counts, in a few words: a percentage alone says nothing. For the Progress page, beside the name. */
export const COUNTS: Record<string, string> = {
  opening_accuracy: 'Accuracy of your opening moves',
  opening_result: 'Winning chance after move 12',
  opening_habits: 'Games with 3 pieces out and castled by move 12',
  first_move_white: 'White games you began with your usual move',
  middlegame_accuracy: 'Accuracy of your moves there',
  middlegame_clean: 'Middle game moves without a mistake',
  endgame_accuracy: 'Accuracy with few pieces left',
  endgame_clean: 'Endgame moves without a mistake',
  endgame_results: 'Good endgames you won',
  stalemate_free: 'Winning games without a stalemate by accident',
  safety: 'Moves that kept your pieces safe',
  threat_awareness: 'Their threats you stopped',
  punishing_mistakes: 'Their mistakes you used',
  spotting_chances: 'Clearly winning moves you found',
  checkmating: 'Checkmates in 1 to 3 moves you found',
  forcing_scan: 'Best checks and takes you found',
  king_own: 'Games where they never had a checkmate',
  castling: 'Games where you castled by move 12',
  first_mistake: 'Games where they made the first big mistake',
  converting: 'Games you won after being clearly ahead',
  defending: 'Games you saved after being clearly behind',
  time_trouble: 'Games where your clock never got very low',
  not_flagged: 'Losses that were not on time',
  pace: 'Time still left at move 20',
  took_time: 'Key moments with 3 seconds of thought or more',
  short_time_clean: 'Moves without a mistake when short of time',
  not_rushed: 'Mistakes that did not come from moving too fast',
  after_mistake: 'Mistakes you did not follow with another',
  tilt: 'Points scored in games right after a loss',
  session_length: 'Points scored from the 4th game of a sitting',
  steady_play: 'Games close to your usual accuracy',
  vs_strength: 'Points scored against players of your rating',
};
