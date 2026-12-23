// He says something to the coach while he plays against the bot, and nothing is stopped. The coach is told the game, what has
// happened since his last message, the bot's last move and how he stands. His next move is his to find: the first time he asks
// for it he hears what to look at. Asked plainly once more in the same position, he hears the move and why. How often he has
// asked is counted here, not by the model.
import type { EngineLine } from '../../src/contracts/types';
import { MAX_MESSAGE, sanToWords, type PlayContext } from '../../src/coach/protocol';
import { standing } from '../../src/coach/brain/scene';
import { cannotPlay } from '../../src/coach/brain/hear/moves';
import { DRILL_ACCEPT_WITHIN } from '../../src/contracts/config';
import { nullMoveFen, uciToSan } from '../../src/core/board';
import { writeWanted } from '../../src/core/cantPlay';
import { turnOf } from './bill';
import type { ChatDeps, ChatRequest } from './chat';
import { findMentions } from './check';
import { thinks, type Part } from './claude';
import { coachSettings } from './data';
import { posKey } from './drawing';
import { applyBoardState } from './game';
import { PAGES_FOR, systemOf } from './handbook';
import { PLAY_CHECK_NODES, lookBefore, parsePlay, playGame } from './play';
import { gameNote, lastMovesNote, openingNote, overNote, roomNote, sinceNote } from './playFacts';
import { WHAT_TO_LOOK_AT, leadIn, type Lead } from './playLead';
import { keepsSecret, namedHere, secretTools, type Secret } from './playSecret';
import { wantsOf } from './playWants';
import { readerFor } from './reader';
import { giveReply } from './reply';
import { readSaid, saidNote, type SaidLine } from './said';
import { addHis, sessionFor, type AskedHere, type CoachSessionRecord, type Emit } from './session';
import { toneNote } from './tone';
import { toolDefsFor } from './toolDefs';
import { Refusal, SIDE, learn, markLines, type Handler } from './toolKit';
import { runTool } from './tools';

/** He is playing: a sentence or two. */
const SENTENCES = 2;
/** When he wants it explained. */
const SENTENCES_MORE = 4;
const MORE = /\b(tell me more|explain|in detail|details|go deeper|more about)\b/i;
/** He has talked about this many positions of one game at most; the oldest is forgotten first. */
const POSITIONS = 60;

// ---------- what he asked for ----------

/** Counts what he wants in this position. `tell` ("just tell me") is asking for the move when that was talked about here. */
function count(here: AskedHere, words: string): 'move' | 'help' | null {
  const w = wantsOf(words);
  const wants = w === 'tell' ? (here.move || here.help ? 'move' : null) : w;
  if (wants) here[wants]++;
  return wants;
}

/** What he has asked for in this position so far, with what he asked on the page meanwhile. That is only counted when nothing was
 *  played in between: else nobody knows which position it was about. */
function hereOf(s: CoachSessionRecord, p: PlayContext, key: string, said: readonly SaidLine[]): { here: AskedHere; before?: string[] } {
  const before = s.live?.moves;
  const live = (s.live ??= { moves: [], at: {} });
  live.moves = p.moves;
  const here = (live.at[key] ??= { move: 0, help: 0, known: [] });
  const [oldest, ...more] = Object.keys(live.at);
  if (more.length >= POSITIONS) delete live.at[oldest];
  if (before && before.join() === p.moves.join()) for (const l of said) if (l.who === 'you') count(here, l.text);
  return { here, ...(before ? { before } : {}) };
}

// ---------- his next move ----------

const MOVE = '[The player\'s next move]';

function toldNote(x: Lead, first: boolean): string {
  const m = x.move;
  return [
    `${MOVE} ${first ? 'They ask for it a second time in this position: they may hear it now.' : 'They may hear it: they have asked for it twice in this position.'}`,
    `The move: ${m.san} (${sanToWords(m.san)}). Why, said to the player: ${m.why.join(' ')} It can go on: ${m.line.join(' ')}.${m.others.length ? ` About as good: ${m.others.join(', ')}.` : ''}`,
    ...(first ? ['Say the move and why, in one sentence.'] : []),
  ].join('\n');
}

const NOT_YET = 'Not the move and not the square it goes to: they are still looking for it. You have not been told it, and your tools leave it out.';
const GENERAL = 'Their three questions, one after the other, beginning with the bot\'s last move.';
const GENERAL_OWN = 'Look at their last move first. What does it want?';

function hintNote(x: Lead | null, wants: 'move' | 'help', times: number): string {
  const again = times > 1;
  return [
    `${MOVE} They ${wants === 'move' ? 'ask what to play' : 'want help with it'}${again ? ', not for the first time in this position' : ''}. Tell them what to look at, in your own words. ${NOT_YET}`,
    `What to look at: ${x ? `${x.first}${again ? ` More than that: ${x.more}` : ''}` : GENERAL}`,
  ].join('\n');
}

/** A move he speaks of that the board will not take, and why: the coach must not send him to play it. */
function barredNote({ why, named }: { why: string; named: Parameters<typeof writeWanted>[0] }): string {
  const san = writeWanted(named);
  return `${san ? `${sanToWords(san)} (${san}): the player` : 'The player'} speaks of a move that cannot be played now. Why, said to the player: "${why}" When that is the move they mean, tell them so with the reason. Never say "play it" about it.`;
}

// ---------- the turn ----------

export async function runPlayTurn(req: ChatRequest, emit: Emit, { stream, engine }: ChatDeps): Promise<CoachSessionRecord> {
  // anything odd in the game is told to the page, and nothing is kept
  const p = parsePlay(req.play);
  const bits = playGame(p), { moves } = bits.parsed;
  const last = moves.at(-1), him = p.playerColor;
  const fen = last?.fenAfter ?? p.startFen;
  const over = overNote(fen, p), hisTurn = SIDE(fen) === him && !over;

  const s = await sessionFor(req.sessionId, 'play', undefined, await coachSettings());
  const words = String(req.message ?? '').slice(0, MAX_MESSAGE).trim() || 'Go on.', said = readSaid(req.said);
  const { here, before } = hereOf(s, p, posKey(fen), said);
  const lines: EngineLine[] = hisTurn ? await lookBefore(engine, fen, PLAY_CHECK_NODES.fast).catch(() => []) : [];
  const theirs = last && last.color !== him ? last : undefined;
  const lead = () => leadIn(engine, fen, lines, theirs && { fen: theirs.fenBefore, uci: theirs.uci }).catch(() => null);

  // ----- what he may hear about his next move -----
  const askedBefore = here.move > 0;
  const wants = hisTurn ? count(here, words) : null;
  const x = wants || here.told ? await lead() : null;
  const first = !here.told;
  if (wants === 'move' && askedBefore && x) here.told = true;
  /** While the bot thinks, the answer to the move that is still to come is kept as well: nobody knows it yet. */
  const board = hisTurn ? fen : over ? null : nullMoveFen(fen);
  const known = new Set(here.known);
  const secret: Secret | null = here.told || !board ? null : {
    fen: board, him, known,
    good: lines.filter((l) => l.win >= lines[0].win - DRILL_ACCEPT_WITHIN).map((l) => l.uci),
    ...(theirs ? { last: { to: theirs.uci.slice(2, 4), took: theirs.san.includes('x') } } : {}),
    reveal: (names) => reveal(names),
  };
  let own = x?.own[here.told ? 2 : here.move + here.help > 1 ? 1 : 0] ?? (wants ? GENERAL_OWN : undefined);
  let named: string[] = [];
  const barred = hisTurn ? cannotPlay(words, { fen, me: him, ...(last ? { last: last.uci.slice(2, 4) } : {}) }) : null;
  const reveal = (names: readonly string[]) => {
    for (const n of names) known.add(n);
    here.known = [...known];
  };
  if (secret) {
    const his = namedHere(secret, [words], []);
    named = his.filter((n) => n.length > 2).map((n) => uciToSan(secret.fen, n) ?? n);
    reveal([...his, ...namedHere(secret, said.filter((l) => l.who === 'you').map((l) => l.text), said.filter((l) => l.who === 'coach').map((l) => l.text)), ...(x && here.move + here.help > 1 ? x.names : []), ...(barred?.why.match(/[a-h][1-8]/g) ?? [])]);
  }
  const nextMove = !hisTurn ? (over ? '' : `${MOVE} It is the bot's turn, and it is thinking. What the player should play depends on its move: say so when they ask.`)
    : here.told ? (x ? toldNote(x, first) : `${MOVE} They may hear it, but the engine does not answer just now: say so when they ask.`)
      : wants ? hintNote(x, wants, here.move + here.help)
        : `${MOVE} ${NOT_YET} When they want help with it, call ${WHAT_TO_LOOK_AT.name}.`;

  // ----- the message -----
  const game = applyBoardState(s, bits, { fen, ply: moves.length, inSideLine: false });
  const told = [
    await toneNote(s, req.style),
    before ? '' : gameNote(p, moves),
    saidNote(said),
    before ? sinceNote(before, p, moves) : '',
    [game, openingNote(moves), lastMovesNote(p, moves), lines[0] ? `How the player stands, as you would say it: "${standing(fen, him, lines[0].win)}"` : '', board ? roomNote(board) : ''].filter(Boolean).join('\n'),
    over,
    [nextMove, named.length && secret ? `The player has named ${named.join(', ')}: about that you may talk.` : '', barred ? barredNote(barred) : ''].filter(Boolean).join('\n'),
    words,
  ];
  // every move in these facts may be spoken of, also one that was taken back
  learn(s, findMentions(told.slice(0, -1).join('\n')).map((m) => m.text));
  if (here.told) markLines({ s, engine, emit }, fen, lines);
  addHis(s, req.said, words, { ply: s.view?.ply, fen: s.view?.fen });
  s.messages.push({ role: 'user', content: told.filter(Boolean).map((text): Part => ({ type: 'text', text })) });

  // ----- the answer -----
  const whatToLookAt: Handler = async () => {
    if (over) throw new Refusal('The game is over.');
    if (!hisTurn) throw new Refusal('It is the bot\'s turn: there is no move to look for yet.');
    const y = await lead();
    if (here.told && y) return { they_may_hear_the_move: y.move };
    here.help++;
    const again = here.move + here.help > 1;
    own = y?.own[again ? 1 : 0] ?? GENERAL_OWN;
    if (y && again) reveal(y.names);
    return { what_to_look_at: y?.first ?? GENERAL, ...(y && again ? { more_than_that: y.more } : {}), note: 'Say it in your own words, without the move and without its square.' };
  };
  const more = { ...(secret ? secretTools(secret) : {}), [WHAT_TO_LOOK_AT.name]: whatToLookAt };
  const read = readerFor(s, bits);
  return turnOf(s, emit, async () => giveReply({
    s, emit, stream,
    ask: { system: await systemOf(s, PAGES_FOR.play), tools: toolDefsFor('play'), messages: s.messages, ...thinks(s), grows: true },
    cap: MORE.test(words) ? SENTENCES_MORE : SENTENCES,
    fallback: () => own,
    reader: () => (secret ? keepsSecret(read(), secret) : read()),
    run: (name, input, out) => runTool({ s, ...bits, engine, emit: out }, name, input, more),
  }));
}
