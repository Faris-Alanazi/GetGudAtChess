// Runs a tool of the coach. Fact tools work out chess facts with chess.js and the engine; board tools are checked first and only
// then forwarded to the page as actions. Every argument is validated: a bad move, square or position is refused and recorded.
import { askQuestion, draw, goToMove, saveDrill, showLine } from './boardTools';
import { EVALUATION_SPEEDS, evaluationOf } from './evaluation';
import { findGames } from './findGames';
import { findMistakes } from './findMistakes';
import { gameOverview, moveDetails } from './gameTools';
import { historyOf, knowHistory } from './history';
import { addNote } from './notes';
import { openingFacts } from './openingFacts';
import { savedCourse, savedDays, savedGames, savedTalks, savedTraining } from './playerData';
import { playerFileText } from './playerFile';
import { attackersTool, evaluateMove, evaluatePosition, listThreats, readMove } from './positionTools';
import { knowMistakes } from './sides';
import { skillDetails } from './skillDetails';
import { Refusal, act, himOf, learn, learnText, oneOf, refused, strArg, type Handler, type Input, type ToolCtx, type ToolOutcome } from './toolKit';

const HANDLERS: Record<string, Handler> = {
  evaluate_position: evaluatePosition,
  evaluate_move: evaluateMove,
  list_threats: listThreats,
  attackers: attackersTool,
  read_move: readMove,
  get_game_overview: (ctx) => gameOverview(ctx),
  get_move_details: moveDetails,
  find_games: async (_ctx, input) => findGames(await savedGames(), input),
  find_mistakes: async (ctx, input) => {
    const found = findMistakes(await savedGames(), input, ctx.game?.id);
    knowMistakes(ctx.s, found.mistakes);
    return found;
  },
  get_evaluation: async (_ctx, input) => evaluationOf({ ...(await savedGames()), ...(await savedTraining()) }, oneOf(input, 'speed', EVALUATION_SPEEDS) ?? 'all'),
  get_opening: async (_ctx, input) => openingFacts({ ...(await savedGames()), progress: await savedCourse() }, input),
  get_player_file: async ({ s }) => {
    const player_file = await playerFileText(s.id);
    learnText(s, player_file);
    return { player_file };
  },
  get_skill_details: async (_ctx, input) => skillDetails(await savedGames(), strArg(input, 'skill', 80)!),
  get_history: async ({ s }, input) => {
    const [games, training, days, talks, progress] = await Promise.all([savedGames(), savedTraining(), savedDays(), savedTalks(), savedCourse()]);
    const before = historyOf({ ...games, ...training, ...days, ...talks, progress, openTalkId: s.id }, input);
    knowHistory(s, before);
    return before;
  },
  go_to_move: goToMove,
  show_line: showLine,
  draw,
  clear_drawings: async (ctx) => (act(ctx, { type: 'clear_drawings' }), { accepted: true }),
  ask_question: askQuestion,
  save_drill: saveDrill,
  add_note: addNote,
};

/** These answer about the game or the board of the talk: the player has the same side there. The others tell of other games too. */
const HERE = new Set(['evaluate_position', 'evaluate_move', 'list_threats', 'attackers', 'read_move', 'get_game_overview', 'get_move_details']);

/** `more`: tools that only one kind of talk has. */
export async function runTool(ctx: ToolCtx, name: string, rawInput: unknown, more: Record<string, Handler> = {}): Promise<ToolOutcome> {
  const handler = more[name] ?? HANDLERS[name];
  const input = (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : null) as Input | null;
  try {
    if (!handler) throw new Refusal(`There is no tool called ${name}.`, 'bad_tool_input');
    if (!input) throw new Refusal('The tool input was not an object.', 'bad_tool_input');
    const result = await handler(ctx, input);
    learn(ctx.s, result, HERE.has(name) ? himOf(ctx) : undefined);
    return { content: JSON.stringify(result), isError: false };
  } catch (e) {
    if (e instanceof Refusal) return refused(ctx, name, rawInput, e.message, e.kind);
    return refused(ctx, name, rawInput, `The tool failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
