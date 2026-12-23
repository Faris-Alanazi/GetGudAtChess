// What he wants to hear about his next move while he plays. How often he has asked decides what he is told (playTurn.ts), so
// code reads it, not the model. The page's own rules know the short ways to say it; here are the long ones too.
import { commandIn, unsure } from '../../src/coach/brain/hear/commands';
import { plain } from '../../src/coach/brain/hear/words';

/** `tell`: "just tell me": what it belongs to is what was talked about before. */
export type Wants = 'move' | 'help' | 'tell' | null;

/** He says that he does not want it. What is left of his words is read. */
const NOT_THAT = /\b(dont|do not) (help|tell|show|give|say|spoil|need|want)\b( (me|it|to|you|be|told|hear|see|a|any|more|the))*( (move|answer|solution|hints?|clues?|tips?|help|yet|please))?|\b(no|without)( any| more)? (hints?|tips?|clues|help)\b/g;

const AGAIN = /\b(say|tell|repeat) (it|that|me)( \w+)? again\b|^again$/;
const KNOWS = /(?<!\b(can|could|may|do) )\bi (know|knew|saw|had|see|found|got) (\w+ )?(the|a) (better|best|right|winning)\b/;
/** About a move that was played or that he has named, or about getting better one day. */
const ELSEWHERE = [
  /\bhave (played|done|moved|gone|taken|put)\b|\b(was|were) (that|it|there|this|better|best|right|correct|bad|ok|okay|good|my)\b|\bmove (was|were)\b|\bdid (i|you|he|she|they)\b/,
  /\b(is|isnt|would) (that|it|this) (really |still )?(the|a) (best|right|better|good|correct)\b|\bis the (plan|idea) to\b/,
  /^(oh |uh |ah )*(no+|nope|nah)( no+)*$|\b(which|what) one (is better|(would|should|do) (i|you|we)( \w+){1,3})$|\w+ or \w+( \w+)* (which|what)( one)? is better\b|\bbetween \w+( \w+)* and \w+/,
  /\bin my course\b|\bi (want to|wanna|will|ll|can) (find|do|try|solve) it( \w+)?$|\blet me (do|find|try|think)\b/,
  /\b(next time|in general|generally|usually|normally|(get|getting) better|improve my (chess|game|rating)|train|training|practi[sc]e|learn|study|win more|lose so|more games|without me)\b/,
  /\bwith my (openings?|endgames?|tactics|time)\b|\bplay the \w+|\byou (mean|think of|say|like)\b/,
  /\b(i thought|thats|(that|it|this) (is|was)|its|wasnt|isnt|not) (\w+ ){0,2}(best|better|right|correct|good)\b|\b(best|better|right|good) way to (learn|train|get|improve|study|practi[sc]e)\b/,
  AGAIN, KNOWS,
];
/** About what the other side does. "He takes my rook, what do I do?" still asks for the player's own move. */
const THEIRS = [
  /\b(he|she|they|him|them|his|their|bot|that \w+) (\w+ )?(want|wants|threaten|threatens|threatening|do|does|doing|play|plays|up to)\b|\b(should|would|could|can|will|do|does) (he|she|they|the bot|my opponent)\b/,
  /\b(his|her|their|its) (\w+ )?(plan|idea|threat|point|move|answer|reply|response)\b|\b(best|better|good|right|strong) (\w+ )?for (him|her|them|the bot)\b/,
  /\bwhich piece (is|are|attacks|protects|defends|guards|takes)\b/,
];
const MINE = /\bwhat (should|do|can|must|could) i (\w+ )?(do|play)\b|\btold me what to\b/;
/** A hypothetical "if he takes" is not about what he does, but about the player's answer to it. */
const IF = /\b(if|when|after) (he|she|they|the bot) \w+/g;

const GOOD = '(best|right|correct|good|strong|strongest|better|winning)';
const MOVE = [
  /\bwhat (else )?(should|shall|do|would|could|can|must|am|will) (i|we|you) (\w+ ){0,2}(play|do|move|go|make|recommend|suggest|advise|choose|pick)\b/,
  /\bi should (\w+ )?(play|do|move|go)\b|\bwhat (else )?(am i|are we) supposed to\b|\bwhat (should|could|would) (my|the) (next )?move be\b|\bmy next move\b/,
  new RegExp(`\\b(what|whats|which|any|tell|show|give|get|know|there|say|want|need|please|so|the) (\\w+ ){0,4}${GOOD} (move|moves|one|here|now|then|square|option|continuation|thing|choice)\\b`),
  new RegExp(`\\b(whats|what is|which is|which one is) ${GOOD}\\b|^(something|anything|something even) better$|^(the |my )?best (move|continuation|option)\\b`),
  /\bwhich move (\w+ )?(should|do|would|is right)\b|\bwhat (comes|is|s) next in this\b|\bwhat is the next move\b/,
  /\b(tell|show|give|say|get|just|need|want|got)( me)?( \w+){0,2} (move|answer|solution)\b|^(the )?(move|answer|solution)( please| now)?$|\btold me what to\b|\bwhats the move\b|\bwhat is the move\b/,
  /\b(pick|choose|find) (one|a move|something|it) for me\b|\b(pick|choose|find) me (one|a move|something)\b/,
  /\bwhat (does|would|do|is) (the |your |most |strong )?(engine|stockfish|computer|theory|book|course|people|players|others|masters|grandmasters|gms|\w+(?<!he|she|they|it|that|this|white|black)) (\w+ )?(play|recommend|suggest|say)s?( here| now| there)?$/,
  /\bwhat (does|would|do) (the )?(engine|stockfish|computer|theory|book|course)\b.*\b(play|do|move)\b/,
  /\bwhat to (play|do|move)\b|\b(what now|now what)( \w+)?$|\b(what|how) would (a )?((strong|good|better|best|great|real) )?(player|master|grandmaster|magnus|pro|\w+er)s? (\w+ )?(do|play|continue|go on)\b/,
  /\b(any|a|some|your) (suggestions?|recommendations?|advice)\b/,
  /\bwhere (should|do|does|can|could|would|shall) (i|my|the|this|we) (\w+ ){0,3}(go|put|move|place|play|belong)\b/,
  /\bhow (should|do|would|can) (i|we|you) (continue|proceed|go on|play on|play this|play here)\b/,
];
/** What to watch, not what to play. */
const LOOK = /\bplayers? look at\b|\bthoughts\b|\b(what|where) (should|do|must|to|can) (i )?(have to |need to )?(look|watch|think|check|focus|pay|worry|care|know)\b|\bwhat to look\b|\btrying to do here\b/;
const HELP = [
  LOOK, /\bmissing\b|\b(right|some) direction\b|\bblank\b/,
  /\b(hint|clue|tip)s?\b|\bhelp\b|\boptions\b|\btoo (vague|general)\b|\bcant decide\b|\b(im|am i|i am|totally|really|kind of) (stuck|clueless)\b|\bno (idea|clue|plan)\b/,
  /\bi (really |honestly )?(dont|do not|cant|cannot) (know|see|find|think of)\b|\bnothing comes to mind\b|\bnot sure (what|how|where|which)\b|^(still |i got |i have )*nothing$/,
  /\b(is|isnt) (there (something|anything|a (tactic|trick|chance|fork|pin|mate|checkmate|threat|way))|(something|anything))\b|\bdo i have (something|anything|a (tactic|trick|chance|fork|pin|mate|checkmate|way))\b|\bdo you see\b/,
  /\bhow (do|can|could|should|would) i (defend|stop|save|protect|get out|escape|avoid|handle|deal|punish|answer|react|attack|win|use|improve|help)\b/,
  /\bwhich piece (should|do|can|could|would)\b|\bwhat(s| is) (really |most )?(important|going on|the point)\b|\bwhat matters\b|\b(bad|worst|worse|useless|lazy|weakest) piece\b|\bwhich (one )?of my pieces\b/,
  /\b(whats|what is|what are|what would be|any|have|need) (\w+ ){0,2}(plan|idea|ideas|plans)\b|^(\w+ ){0,2}and now$|^now$/,
];
/** "Just tell me", with nothing said about what. */
const TELL = /^(?:\w+ ){0,5}((tell|show|give) me|say it|spoil it|(give|say) (it|that)( to me)?|you play( it)?|play (it )?for me|what is it|whats it|i (already )?asked( you)?( already)?|you (didnt|did not|never) answer(ed)?( me| my question)?|(show me |draw )(it )?((the |an )?arrow|on the board|it))( (then|now|please|pls|already|coach|again|man|bro|dude))*$/;

export function wantsOf(words: string): Wants {
  const t = plain(words).replace(NOT_THAT, ' ').replace(IF, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (ELSEWHERE.some((re) => re.test(t)) || (THEIRS.some((re) => re.test(t)) && !MINE.test(t))) return null;
  const does = commandIn(t, 'end');
  if (does === 'better' || (!LOOK.test(t) && MOVE.some((re) => re.test(t)))) return 'move';
  if (TELL.test(t) || does === 'show') return 'tell';
  return does === 'hint' || unsure(t) || HELP.some((re) => re.test(t)) ? 'help' : null;
}

/** The game is stopped at a mistake: "what should I have played?" asks for the better move there, as "what should I play?" does. */
const BETTER = [
  /\bwhat (else )?(should|could|would|can|must) ((the|a) )?(\w+ ){1,3}have (\w+ )?(played|done|moved|gone|chosen|picked|tried)\b|\bwhat should my move have been\b/,
  /\bwhat i (should|could) have (\w+ )?(played|done)\b|\b(where|which \w+) should (i|the \w+|my \w+) have (gone|moved|put|played|placed|been)\b/,
  /\bwhat (was|were|am) (i|we) (supposed|meant) to (play|do|move)\b|\byou (want|wanted|expect|expected) me to (play|do|move)\b|\bwhat move did you (want|mean|have in mind)\b|\bwhat did i (have|need) to (play|do|move)\b/,
  /\b(what|whats|which)( move| one)? (was |is |were |would be |would have been |had been )?(the )?(\w+ )?(better|best|right|correct|stronger|strongest)\b(?! (about|for|now|on))/,
  /\b(was|is|were|are) there (\w+ ){0,2}(better|stronger)\b|\bhow (should|could) i have (\w+ )?(played|moved|done)\b|^(and |so |ok )*the (better|best|right|correct) (move|one)$/,
  /\bwhats? (does |did )?(stockfish|(the )?(engine|computer)) (want|say|think|play|suggest|recommend)s?\b|^(please |pls )*(the )?(best |better |right )?move( please| pls)?$|^(and |so |something |anything )*better$|\bwhat was it( then| now)?$/,
  /\bwhat (was|is) the (engine |computer )?move\b|\bwhat else (was|is) there\b|\balternatives?\b|\bwhat (was|is|would be) your (move|idea|choice|pick)\b|^(and |so |ok |what )*instead( what| then)*$/,
  /\b(tell|show) me( (now|then|please|pls|already))*$/,
];
/** He looks for it himself, speaks of the other side, says what he thought, or asks which button to press. */
const NOT_BETTER = [
  /\b(ill|let me|want to|wanna|gonna|will|try to) (find|look for|work out)\b|\b(he|she|they|him|them|white|black|the bot) have (\w+ )?(played|done|moved)\b/,
  /\b(i thought|thats|that is|its|it is|wasnt|isnt|not) (\w+ ){0,3}(best|better|right|correct|good)\b|^(and |so |but )*(that|it|this) was\b|\b(best|better|right|good) way to (learn|train|get|improve|study|practi[sc]e)\b/,
  /\b(his|her|their|its) (\w+ )?(move|one|best|answer|reply|idea|plan)\b|\bfor (him|her|them|white|black|the bot)\b/, AGAIN, KNOWS,
  /\btake (it|that|this|my move|the move) back\b|\bkeep (it|that|my move|the move)\b/,
];

export function asksBetter(words: string): boolean {
  const t = plain(words).replace(NOT_THAT, ' ').replace(/\s+/g, ' ').trim();
  if (!t || NOT_BETTER.some((re) => re.test(t))) return false;
  if (commandIn(t, 'why') === 'better' || BETTER.some((re) => re.test(t))) return true;
  const wants = wantsOf(words);
  return wants === 'move' || wants === 'tell';
}
