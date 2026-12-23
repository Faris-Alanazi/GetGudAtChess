// The coach's tools as the model reads them, and which of them belong to which kind of talk. What they do is in positionTools.ts,
// gameTools.ts and boardTools.ts, or beside the definition; every call goes through tools.ts.
import type Anthropic from '@anthropic-ai/sdk';
import type { Brush, CoachMode } from '../../src/coach/protocol';
import { GET_EVALUATION } from './evaluation';
import { COLORS, FIND_GAMES } from './findGames';
import { FIND_MISTAKES } from './findMistakes';
import { GET_HISTORY } from './history';
import { LESSON_LINE } from './lessonLine';
import { LESSON_STEP } from './lessonStep';
import { GET_OPENING } from './openingFacts';
import { WHAT_TO_LOOK_AT } from './playLead';
import { SHOW_POSITION } from './talkTools';

type Tool = Anthropic.Beta.BetaTool;
const BRUSHES: Brush[] = ['green', 'red', 'blue', 'yellow'];

const fenProp = { type: 'string', description: 'A position in FEN. Leave out to use the position on the board now.' };

const TOOL_DEFS: Tool[] = [
  {
    name: 'evaluate_position',
    description: 'Engine check of a position: winning chance for the side to move and the best few moves with their lines. Use before saying anything about who is better or what the best move is.',
    input_schema: { type: 'object', properties: { fen: fenProp }, additionalProperties: false },
  },
  {
    name: 'evaluate_move',
    description: 'Engine check of one move in a position: how much winning chance it loses, its label, the best move instead, the line that punishes it, and "what_goes_wrong": the reason on the board in checked steps (what the move leaves unprotected or allows, and what is then taken). Use for every "what if I play this?" and every "why?".',
    input_schema: {
      type: 'object',
      properties: { move: { type: 'string', description: 'The move in SAN (Nf3) or UCI (g1f3).' }, fen: fenProp },
      required: ['move'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_threats',
    description: 'What each side threatens right now (captures that win material, checkmates in one) and which pieces are in danger: pieces the other side can take and come out ahead. Same words as the board-vision practice.',
    input_schema: { type: 'object', properties: { fen: fenProp }, additionalProperties: false },
  },
  {
    name: 'attackers',
    description: 'Which pieces of each side attack or defend one square.',
    input_schema: {
      type: 'object',
      properties: { square: { type: 'string', description: 'A square such as e4.' }, fen: fenProp },
      required: ['square'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_game_overview',
    description: 'The saved analysis of a whole game: result, accuracy, for a lost game the one reason it was lost (as the game\'s report tells the player), what the player did well, where they left the openings course, and every costly move they made, with move number, what was played, the better move, the kind of mistake and the cost.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_move_details',
    description: 'Everything saved about one move of a game: who played it, winning chance before and after, label, the best move, the engine lines, the punishing line, and for a move that cost something "what_went_wrong": the reason on the board in checked steps.',
    input_schema: {
      type: 'object',
      properties: { ply: { type: 'integer', description: 'Half-move number in this game, as get_game_overview gives it: 1 = the first move played, 2 = the reply.' } },
      required: ['ply'],
      additionalProperties: false,
    },
  },
  FIND_GAMES,
  FIND_MISTAKES,
  GET_EVALUATION,
  GET_OPENING,
  GET_HISTORY,
  {
    name: 'get_player_file',
    description: 'What the app knows about the player, in the words of its pages: where they stand and the road to each of their goals, why they lose, their mission of the week, every part of their game with its verdict, today\'s 30 minutes, what they train and how it goes, their newest games, the lessons and talks so far, your earlier notes, their week and their openings. It is also at the end of your instructions, as it was when this talk began: ask for it again only when they played or trained since.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_skill_details',
    description: 'One number of the evaluation of the player in full: what it means, their number, what it is compared with and the verdict, the details behind it, and its last weeks. Name the part of their game, or the number, as the player file writes it.',
    input_schema: {
      type: 'object',
      properties: { skill: { type: 'string', description: 'For example "Seeing their threats", or "Checkmates in 1 to 3 moves you found".' } },
      required: ['skill'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_move',
    description: 'The board-vision picture of one move, in the words of the board-vision practice: what the move attacks, what is in danger after it (both sides), and what it protected or left with no protector. Give the move as it is written (for example Nf3) and, when it is not the position on the board now, the position before the move.',
    input_schema: {
      type: 'object',
      properties: { move: { type: 'string', description: 'The move, for example Nf3 or g1f3.' }, fen: fenProp },
      required: ['move'],
      additionalProperties: false,
    },
  },
  {
    name: 'go_to_move',
    description: 'Jump the board to a move of the game (after that half-move is played; 0 = the start).',
    input_schema: { type: 'object', properties: { ply: { type: 'integer' } }, required: ['ply'], additionalProperties: false },
  },
  {
    name: 'show_line',
    description: 'Put a few moves on the board. The player steps through them with Next and Back. Starts from the board now, or from a move of the game with from_ply. Only moves of the game or of a tool result.',
    input_schema: {
      type: 'object',
      properties: {
        moves: { type: 'array', items: { type: 'string' }, description: 'Moves in SAN or UCI, at most 12.' },
        from_ply: { type: 'integer', description: 'Start from the position after this half-move of the game.' },
        title: { type: 'string', description: 'A few words, for example "How this gets punished".' },
      },
      required: ['moves'],
      additionalProperties: false,
    },
  },
  {
    name: 'draw',
    description: 'Extra arrows and highlighted squares on the board now. Rarely needed: the app already draws every move and square you name. An arrow must be a legal move or a real attack in the position shown. green: a good idea. red: danger. yellow: look here. blue: anything else.',
    input_schema: {
      type: 'object',
      properties: {
        arrows: {
          type: 'array',
          items: {
            type: 'object',
            properties: { from: { type: 'string' }, to: { type: 'string' }, color: { type: 'string', enum: BRUSHES } },
            required: ['from', 'to'],
            additionalProperties: false,
          },
        },
        squares: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              square: { type: 'string' },
              color: { type: 'string', enum: BRUSHES },
              label: { type: 'string', description: 'At most 3 characters, such as "!" or "?".' },
            },
            required: ['square'],
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'clear_drawings',
    description: 'Remove all arrows and highlights.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ask_question',
    description: 'Ask the player a question about the position on the board now. The app works out the right answer with the engine and checks the reply. kind best_move: the player plays the best move. kind threat: the player shows what the side that just moved threatens. kind safe: the player says whether a move is safe (give move). One question at a time: ask it, then stop and wait.',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['best_move', 'threat', 'safe'] },
        question: { type: 'string', description: 'The question, in one short sentence.' },
        move: { type: 'string', description: 'For kind safe: the move to judge (SAN or UCI).' },
      },
      required: ['kind', 'question'],
      additionalProperties: false,
    },
  },
  {
    name: 'save_drill',
    description: 'Save a position as a practice drill. Only works when the engine finds one clearly best move. Uses the position before the given game move, or the board now.',
    input_schema: {
      type: 'object',
      properties: { ply: { type: 'integer', description: 'The game move the player got wrong (the drill is the position before it).' } },
      additionalProperties: false,
    },
  },
  {
    name: 'add_note',
    description: 'Save a short note for later talks about a habit of the player that is worth remembering, tied to a real game and move that shows it.',
    input_schema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        ply: { type: 'integer' },
        topic: { type: 'string', description: 'Two to four words.' },
        text: { type: 'string', description: 'One or two short sentences.' },
      },
      required: ['game_id', 'ply', 'topic', 'text'],
      additionalProperties: false,
    },
  },
];

const POSITION_TOOLS = ['evaluate_position', 'evaluate_move', 'list_threats', 'attackers', 'read_move'];
const ABOUT_HIM = ['get_player_file', 'get_skill_details', 'get_evaluation', 'find_games', 'find_mistakes', 'get_opening'];

const pick = (...names: string[]): Tool[] => names.map((n) => TOOL_DEFS.find((t) => t.name === n)!);

/** A position that is not from a saved game: nothing of one to look up, and no moves of one to jump to. */
const ONE_BOARD = pick(...POSITION_TOOLS, ...ABOUT_HIM, 'draw', 'clear_drawings');

/** A game that is going on: his board, and a hint for the move he looks for. */
const PLAY = [...ONE_BOARD, WHAT_TO_LOOK_AT];

/** A lesson is about one moment: the facts, and the step he asks for. What comes later in the game stays a surprise. */
const LESSON = [...pick(...POSITION_TOOLS, 'get_move_details', 'find_mistakes', 'get_skill_details'), LESSON_LINE, LESSON_STEP];

const and = (t: Tool, more: Record<string, unknown>): Tool =>
  ({ ...t, input_schema: { ...t.input_schema, properties: { ...(t.input_schema.properties as object), ...more } } });

/** No board on the page: the coach says which game it means, and which position. */
const TALK = [
  ...pick(...ABOUT_HIM, 'get_history'),
  ...pick('get_game_overview', 'get_move_details').map((t) => and(t, {
    game_id: { type: 'string', description: 'The game, by the id another tool gave you. Leave out for the game you looked at last.' },
  })),
  ...pick(...POSITION_TOOLS).map((t) => and(t, {
    fen: { type: 'string', description: 'A position in FEN, as a tool gave it to you. Leave out for the position you showed last.' },
    he_plays: { type: 'string', enum: [...COLORS], description: 'The side the player has. Only for a position that is not from one of their games.' },
  })),
  SHOW_POSITION,
];

/** The tools for each kind of talk, always in the same order: what stands before a talk may not change while it goes on. */
export const toolDefsFor = (mode: CoachMode): Tool[] =>
  (mode === 'review' ? TOOL_DEFS : mode === 'lesson' ? LESSON : mode === 'talk' ? TALK : mode === 'play' ? PLAY : ONE_BOARD);
