// What each tool lets the coach do, in plain words, for "What the coach is given" in Settings. The tools are the server's
// (server/coach/toolDefs.ts); toolWords.test.ts sees to it that none is without words here.
import type { CoachMode } from './protocol';

export const MODE_WORDS: Record<CoachMode, string> = {
  talk: 'On his page', lesson: 'In a lesson', review: 'Beside a game', position: 'Analysis board', play: 'While you play',
};

export const TOOL_WORDS: Record<string, string> = {
  evaluate_position: 'Asks the engine how good a position is and what the best moves are.',
  evaluate_move: 'Asks the engine what one move loses, and why.',
  list_threats: 'Lists what each side threatens and what is in danger.',
  attackers: 'Lists which pieces attack or protect one square.',
  read_move: 'Reads one move with your three looks: attacks, danger, protection.',
  what_to_look_at: 'Finds a hint for your next move, without the move.',
  get_game_overview: 'Reads the saved analysis of a game.',
  get_move_details: 'Reads everything about one move of a game.',
  get_player_file: 'Reads the "About you" text again.',
  get_skill_details: 'Reads one of your skills in full, with its last weeks.',
  get_evaluation: 'Reads your Progress page: the forecast, why you lose, and what works.',
  find_games: 'Looks through your games.',
  find_mistakes: 'Finds the same kind of mistake in your games.',
  get_opening: 'Reads an opening from the course, and how your games in it went.',
  get_history: 'Looks up how you trained, and your earlier lessons and talks with him.',
  show_position: 'Shows you a position on a small board.',
  go_to_move: 'Moves the board to a move of the game.',
  show_line: 'Puts a few moves on the board for you to step through.',
  draw: 'Draws arrows and coloured squares (checked by the app first).',
  clear_drawings: 'Removes his drawings.',
  ask_question: 'Asks you a question the app can check.',
  lesson_step: 'Passes your answer on to the lesson, or takes the next step you asked for.',
  save_drill: 'Saves a position for you to practise.',
  add_note: 'Saves a short note about a habit, for later talks.',
};
