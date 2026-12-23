// Every sentence about one item that depends on what happened: the question, the verdict, what the answer does, what he
// played in his game. Plain words, one place, tested without a browser. (The page's words: pageWords.ts, the end: summary.ts.)
import { sanToWords } from '../../coach/protocol';
import type { LeakCause } from '../../contracts/types';
import { LEAK_NAMES, LOOK_NAMES, SPOTS } from '../../eval';
import { applySan, applyUci, lineFacts, moveWords, type LineFacts } from '../../rush/run';
import { THEME_NAMES } from '../../rush/themes';
import type { RushPuzzle, RushTheme } from '../../rush/types';
import type { TrainerItem, TrainerMode } from '../../trainer/types';
import { PART_NAME } from '../train/day/words';
import { checkedWords, lookOf } from '../train/vision/round';
import { answerOf, type FindPlay } from './find';
import { netWorth, outcomeWords } from './outcome';
import { isOver, type Play } from './play';
import { safeAnswer, type SafePlay } from './safe';

export const MODE_TITLE: Record<TrainerMode, string> = {
  today: PART_NAME.mix, aim: 'Weak spots', rush: PART_NAME.rush, mistakes: 'My mistakes', puzzles: 'Puzzles', safe: 'Safe or not?', look: 'Board vision',
};
export const KIND_NAME: Record<TrainerItem['kind'], string> = { puzzle: 'Find the move', safe: 'Safe or not?', look: 'Board vision' };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const sideName = (fen: string): 'White' | 'Black' => (fen.split(' ')[1] === 'b' ? 'Black' : 'White');
export const turnWords = (fen: string): string => `${sideName(fen)} to move`;

/** The kinds of a puzzle, those that say what it is about before those that only say when it happens. */
const WHEN: RushTheme[] = ['endgame', 'opening', 'other'];
const telling = (themes: RushTheme[]) => [...themes.filter((t) => !WHEN.includes(t)), ...themes.filter((t) => WHEN.includes(t))];

/** An item in a list: its kind and what it was about. */
export function itemWords(it: TrainerItem): { kind: string; about: string } {
  const kind = KIND_NAME[it.kind];
  if (it.kind === 'safe') return { kind, about: capital(sanToWords(it.round.san)) };
  if (it.kind === 'look') return { kind, about: capital(sanToWords(it.stretch.moves[0].picture.san)) };
  const p = it.puzzle;
  const about = p.spot ? SPOTS[p.spot].name : p.cause ? LEAK_NAMES[p.cause].name : THEME_NAMES[telling(p.themes)[0] ?? 'other'];
  return { kind, about };
}

/** The tags under the board. In "My mistakes" every position is from his games, so only there that goes without saying. */
export function tagsOf(it: TrainerItem, mode: TrainerMode): string[] {
  const own = it.kind === 'puzzle' && it.puzzle.source === 'own' && mode !== 'mistakes';
  return [...(own ? ['From your game'] : []), ...(it.why === 'again' ? ['Missed before'] : [])];
}

/** Where a saved position is from, for the Bookmarks list. */
export function saveWords(it: TrainerItem): string {
  const { kind, about } = itemWords(it);
  return `${it.kind !== 'puzzle' ? kind : it.puzzle.source === 'own' ? 'A mistake from your game' : 'A puzzle'}: ${about}`;
}

// ----- the question and the answer -----

interface Verdict { tone: 'good' | 'bad' | 'plain'; text: string }

/** One line, once it is judged. */
function verdictOf(p: FindPlay | SafePlay): Verdict {
  if (p.kind === 'puzzle') {
    if (p.end === 'shown') return { tone: 'plain', text: 'The answer' };
    if (p.end === 'missed') return { tone: 'bad', text: 'Not this one.' };
    if (p.hint) return { tone: 'plain', text: 'Right, with a hint.' };
    return { tone: 'good', text: answerOf(p).better ? 'A good move.' : 'Right.' };
  }
  if (p.said !== p.round.safe) return { tone: 'bad', text: p.round.safe ? 'This one is safe.' : 'This one is not safe.' };
  if (p.round.safe) return { tone: 'good', text: 'Right, it is safe.' };
  return p.sawWhy ? { tone: 'good', text: 'Right, and you found their answer.' } : { tone: 'plain', text: 'Right, it is not safe.' };
}

/**
 * The line at the top of the panel: the question, and in its place the verdict as soon as there is one. `look`: which
 * look of board vision he is looking at again (the last one without it).
 */
export function headlineOf(p: Play, look?: number): { tone: Verdict['tone'] | 'ask'; text: string } {
  if (p.kind === 'look') {
    const { phase, results } = p.round;
    if (phase !== 'checked') return { tone: 'ask', text: LOOK_NAMES[lookOf(p.round)].question };
    const { clean, text } = checkedWords(results[look ?? results.length - 1]);
    return { tone: clean ? 'good' : 'bad', text };
  }
  if (isOver(p)) return verdictOf(p);
  if (p.phase === 'mark') return { tone: 'bad', text: p.kind === 'safe' ? 'Not that answer.' : verdictOf(p).text };
  if (p.kind === 'safe') return p.phase === 'reply' ? { tone: 'good', text: 'Right, not safe. Now play their answer.' } : { tone: 'ask', text: 'Is this move safe?' };
  if (p.phase === 'reply') return { tone: 'good', text: 'Right. Now their answer.' };
  return { tone: 'ask', text: p.moves.length ? 'Right so far. Your move again.' : `${turnWords(p.puzzle.fen)}. Find the best move.` };
}

const fenAfter = (fen: string, moves: string[]): string => moves.reduce((f, m) => applyUci(f, m)?.fen ?? f, fen);

/** What the line brings is said already by the move that is named: "takes the rook on e1. You win a rook." */
const saidBy = (move: string, outcome: string): boolean => {
  const taken = / takes the (\w+) on /.exec(move)?.[1];
  return !!taken && [`You win a ${taken}.`, `You lose a ${taken}.`].includes(outcome);
};

/** He ends with less than he gave: the count alone would look like a mistake, so what he gets for it is said with it. */
const behind = (f: LineFacts): boolean => netWorth(f) < 0 && !f.mate;
const but = (end: string, reason: string): string => `${end.slice(0, -1)}, but ${reason}.`;

/** What a puzzle gives something up for: its new queen, when the pawn stands one step from the last row at the end. */
function worthOf(p: RushPuzzle, line: string[], given: string): string {
  const rows = fenAfter(p.fen, line).split('/');
  const close = sideName(p.fen) === 'White' ? rows[1].includes('P') : rows[6].includes('p');
  if (!close || !p.themes.includes('promotion')) return 'it is worth it';
  return `${/give up \w+ pawns?\.$/.test(given) ? 'another one' : 'your pawn'} is about to become a queen`;
}

function findWords(p: FindPlay, pv: string[] | undefined): string[] {
  const a = answerOf(p, pv);
  const lead = p.puzzle.lead ? 1 : 0;
  // solved: the first move, the idea of the puzzle. Missed: the move he missed
  const at = p.end === 'solved' ? lead : a.base;
  const fen = fenAfter(a.startFen, a.line.slice(0, at));
  const move = moveWords(fen, a.line[at]);
  const out = [p.end === 'solved' ? `${capital(move)}.` : `Best: ${move}.`];
  if (a.better) out.push(`The engine's first choice: ${moveWords(fen, a.better)}.`);
  // a line of one move needs no summary: the words of the move say what it takes and whether it is checkmate. The
  // engine's line from his own position is cut short, so it is only told when it wins something.
  const line = a.line.slice(lead);
  const facts = lineFacts(p.puzzle.fen, line);
  const told = line.length > 2 && (p.puzzle.source === 'lichess' || facts.mate || netWorth(facts) > 0) ? outcomeWords(facts) : '';
  if (told && !saidBy(move, told)) out.push(behind(facts) ? but(told, worthOf(p.puzzle, line, told)) : told);
  return out;
}

/** A move that costs this much winning chance although the line shows hardly a pawn lost: the words say so. */
const MUCH = 30;

function safeWords(p: SafePlay): string[] {
  const { line } = safeAnswer(p);
  const after = applyUci(p.round.fen, p.round.uci);
  if (!after || !line[1]) return [];
  const reply = moveWords(after.fen, line[1]);
  if (p.sawWhy && p.round.also?.includes(line[1])) return [`They answer: ${reply}. Even stronger: ${moveWords(after.fen, p.round.replies[0])}.`];
  const facts = lineFacts(p.round.fen, line);
  if (!p.round.safe) {
    const lost = outcomeWords(facts, 'lose');
    const more = netWorth(facts) >= -1 && p.round.cost >= MUCH;
    return [[`They answer: ${reply}.`, !saidBy(reply, lost) && lost, more && 'Your chances drop a lot.'].filter(Boolean).join(' ')];
  }
  const end = outcomeWords(facts) || 'Nothing is lost.';
  return [`Their best try: ${reply}. ${behind(facts) ? but(end, 'you stand just as well') : end}`];
}

/** One or two sentences on what the answer does (`pv`: the engine's saved line, for his own positions). Board vision has its own list of them (the looks). */
export const answerWords = (p: Play, pv?: string[]): string[] => (p.kind === 'puzzle' ? findWords(p, pv) : p.kind === 'safe' ? safeWords(p) : []);

/** What the move he played in the game did, by its kind of mistake. */
const OWN_REASON: Partial<Record<LeakCause, string>> = {
  allowed_mate: 'That move let them checkmate you.',
  hung_piece: 'That move left a piece free to take.',
  walked_into_tactic: 'That move let them win something with a trick.',
  missed_threat: 'They were threatening something, and that move did not stop it.',
  missed_shot: 'You had a winning move here and played something else.',
};

/** One of his own positions: what he played in the game, and why it was a mistake. `tried`: his move just now. */
export function gameStory(p: RushPuzzle, tried: string | undefined): string[] {
  const game = p.source === 'own' && p.playedSan ? applySan(p.fen, p.playedSan) : null;
  if (!game) return [];
  const out = [tried === game.uci ? 'You played the same move in your game.' : `In your game you played ${sanToWords(p.playedSan!)}.`];
  const why = p.cause ? OWN_REASON[p.cause] : undefined;
  if (why) out.push(why);
  // the name of their trick only where the trick is the point (a free piece or a checkmate is said above already)
  if (p.cause === 'walked_into_tactic' && p.threat?.length) out.push(`Their trick: ${p.threat.map((t) => lower(THEME_NAMES[t])).join(', ')}.`);
  return out;
}

/** The same for every kind of item: a safe round says it when he played that very move. */
export function storyOf(it: TrainerItem, play: Play): string[] {
  if (it.kind === 'puzzle') return gameStory(it.puzzle, play.kind === 'puzzle' ? play.tried : undefined);
  return it.kind === 'safe' && it.round.mine ? ['You played this move in your game.'] : [];
}

/** What the answer belongs to: the kinds of a puzzle (three at most), or the weak spot of his own mistake. */
export function badgesOf(it: TrainerItem): string[] {
  if (it.kind === 'look') return [];
  if (it.kind === 'safe') return !it.round.safe && it.round.spot ? [SPOTS[it.round.spot].name] : [];
  if (it.puzzle.source === 'own') return [itemWords(it).about];
  return telling(it.puzzle.themes).filter((t) => t !== 'other').slice(0, 3).map((t) => THEME_NAMES[t]);
}
