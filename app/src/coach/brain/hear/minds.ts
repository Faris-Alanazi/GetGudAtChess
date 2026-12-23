// "What did you have in mind?", answered in his own words. Each stretch of what he says is looked at for signs of one of the eight
// meanings, with an eye on who does it ("he was attacking" is a worry, "I was attacking" is a plan to win something). One clear
// meaning is sure; two that pull apart are not.
import { load, playUci } from '../../../core/board';
import { askBoard, fearBoard, planBoard } from '../judge';
import type { Mind } from '../talk';
import { readMove, type MoveBoard, type Reading } from './moves';
import { count, type Ear, type Part } from './types';

/** The six buttons, in the order they stand on the page: "number four". */
export const BUTTONS: Mind[] = ['win', 'fear', 'safe', 'fast', 'none', 'forgot'];
const NUMBER = /^(the |number |answer |option |button |its |it was )*(1|2|3|4|5|6|one|two|three|four|five|six|first|second|third|fourth|fifth|sixth|last)( one| answer| option| button)?$/;
const ORDER: Record<string, number> = { 1: 0, one: 0, first: 0, 2: 1, two: 1, second: 1, 3: 2, three: 2, third: 2, 4: 3, four: 3, fourth: 3, 5: 4, five: 4, fifth: 4, 6: 5, six: 5, sixth: 5 };
export const numberIn = (t: string, n: number): number | null => { const x = NUMBER.exec(t); if (!x) return null; const k = x[2] === 'last' ? n - 1 : ORDER[x[2]]; return k < n ? k : null; };

const THING = '(pawn|pawns|knight|bishop|rook|queen|king|piece|pieces|material|something|exchange|him|her|it|everything|stuff)';
const HIT = '(attack|attacks|attacking|attacked|hit|hits|hitting|threaten|threatens|threatening|threatened|fork|forks|forking|chase|chases|chasing|pin|pins|pinning|target|targeting|annoy|annoying|bother|bothering|trap|trapping|catch|kill|eat|eats|take|takes|taking|win|wins|mate|checkmate|check|grab|grabs|steal|punish|destroy|crush)';

/** Who does it: me or them, when it matters for the meaning. `weak`: it only leans that way. */
interface Sign { mind: Mind; re: RegExp; who?: 'me' | 'them'; weak?: true }
const S = (mind: Mind, re: string | RegExp, more: Omit<Sign, 'mind' | 're'> = {}): Sign => ({ mind, re: new RegExp(typeof re === 'string' ? `\\b(?:${re})\\b` : re.source, 'g'), ...more });

const SIGNS: Sign[] = [
  // ----- he can't say -----
  S('forgot', '(dont|cant|cannot|didnt) (even |really |honestly )?(remember|recall)|how should i know|(cant|couldnt) tell you what|no memory|who (knows|remembers)|(too |so )?long ago|(was this|it was) (last week|yesterday|ages ago)|could be any game|(ten|twenty|thirty|\\d+) games (since|later|a day|that day)'),
  S('forgot', /\bi (just |really |totally )?forgot( it| why| what| that game)?$/),
  // ----- too fast -----
  S('fast', 'auto ?pilot|pre ?-?moved?|(too|so|very|really|way|played|play) (too |so |very |really )?(fast|quick|quickly|hasty|hastily)|(i|just) (did|made|played) it (too )?(fast|quick|quickly)|rush(ed|ing)|(in a|the|such a) hurry|without (really |even )?(thinking|looking)|(had |have |was |with )?no time|not enough time|(low|short|running (out|low)) (on|of) (time|the clock)|time (trouble|pressure|scramble)|(few|\\d+|two|three|five|ten|eleven|twenty|thirty) seconds( left)?|had (like |only |just |about )+(\\w+) (minutes?|seconds?|min)|(minutes|seconds) and i had|go go|(its |just |its just )?(a |my )?habit|always (do|play) (this|that|it|the same)|(i play|play) (this|these|it) (\\w+ ){0,3}every (game|time)|(dont|didnt) even look (at |what )|(didnt|dont|couldnt) (really |even )?(calculate|check|count|consider|look at) (anything|it|much|at all)|(at|on) (my|the) clock|by instinct|instinct|reflex|automatic(ally)?|(my )?hand (was|moved|did)|(first|1st) (square|move|thing) that came|two clicks|blitz(ed|ing) (it|out)|impuls\\w*|spontaneous(ly)?'),
  S('fast', /\bdidnt (really |even |actually )?think( (at all|about it|much|long( enough)?|twice))?$|^(too |so |just |very )*(fast|quick|quickly|hurry)$/),
  // ----- no plan -----
  S('none', 'without (a |any )?(plan|idea)|head was empty|brain was (off|empty)|just (made|played|moved|wanted to make|making|playing) (a|some|any) (random |normal )?(move|piece)|just (a|some|any) (random )?move|just moving|random(ly)?|(didnt|dont) (really )?know what (to|else to) (do|play|move)|no plan|had nothing|wasnt thinking (of |about )?anything|(didnt|dont) (really )?have (a|any) (real |special |particular |concrete )?(plan|idea|reason|goal)|had no (real |special |particular |concrete )?(plan|idea|reason|goal)|moved a piece|had to (play|move) something|out of (ideas|moves)|(nothing|not much) (special|really|in mind|in particular)|no (real |special |particular )?reason|just clicked|(just )?wanted to see what happens|bored|see what happens|no idea (what|why) i'),
  S('none', /^(there was |i had )?(no|nothing|none)( (real|special|particular|good))?( (plan|idea|reason|goal|thought)s?)?( (just|at all|really|there|honestly|in mind))*$/),
  // ----- not seen -----
  S('safe', '(didnt|dont|couldnt) see (any|a|the) (danger|problem|risk|threat|issue)'),
  S('unseen', '(didnt|never|hadnt|havent|couldnt|wasnt|dont) (even |really |actually |just |fully |once )?(see|saw|seen|notice|noticed|spot|spotted|realise|realize|realised|realized|look at|looked at|looking at|consider|considered|expect|expected|expecting|aware|think (about|of) (his|her|their|the|that|this|him)|(calculate|calculated|count|counted|check) (his|her|their|the|that|this))|completely missed|totally missed|just missed|missed (the|that|his|her|their|it|this)|overlooked|oversaw|forgot (about|that|the|his|her|their|to look|to check)|was (totally |completely )?blind|blind spot|(fell|fall|falls) (right |straight )?(for|into)|(walked|walk|walks|ran|run) (right |straight )?into|surprised (me|by)|now i( can)? see it|i( can)? see it now|came out of nowhere|out of (the blue|nowhere)'),
  // ----- it looked safe -----
  S('safe', '(thought|think|thinking|sure|certain|looked|looks|seemed|seems|felt|feels|believed|assumed|figured|told myself|convinced|counted|checked)( \\w+){0,8} (safe|protected|covered|defended|guarded|solid|harmless)|(thought|think|thinking|looked|looks|seemed|felt)( \\w+){0,4} (is|was|its|looks|looked|so|very|totally) (fine|okay|ok)|everything (is|was) (protected|covered|defended|guarded|safe)|(thought|think|sure|certain|believed|assumed|figured)( \\w+){0,4} (cant|couldnt|wouldnt|wont|nobody|nothing)( \\w+){0,3} (take|taken|capture|captured|attack|happen|happens|do|bad|wrong)|no danger|no problem|nothing (is|was) happening|nothing (can|could) happen|where is the problem|whats the problem|(safe|solid) (move|square|place|there|enough)|totally safe|completely safe'),
  S('safe', /^(it |that |this )?(was |is |its |looked |looks |seemed |felt )?(totally |completely |perfectly |pretty |very |just )*safe$/),
  S('safe', '(worried|scared|afraid) (about|of) nothing|nothing to (worry|fear|lose)|(position|everything) (is|was|looks|looked|seemed) (so )?(beautiful|great|fine|perfect|good|okay|ok|under control)'),
  S('safe', '(is|was|its|are|were) (totally |completely |perfectly )?(protected|defended|guarded|covered)( (there|enough|twice|by))?', { weak: true }),
  S('safe', '(he|she|they|white|black) (cant|couldnt|wont|wouldnt) (just |really )?(take|do|capture|attack)|nobody (can|could) (take|attack)|i (can |could )?(just )?(take|took) (him |it |her )?back', { weak: true }),
  // ----- a worry -----
  S('fear', '(afraid|scared|fear|feared|worry|worried|worries|worrying|nervous|panic|panicked|panicking|anxious|terrified|uncomfortable|threat against me)|(didnt|dont|not|never|wouldnt) dare|too (risky|dangerous)|looked (risky|dangerous)'),
  S('fear', `(is|was|were|are|kept|keeps|started|wants?|wanted|going|gonna|about|trying|could|can|would|will|might) (to )?(just )?${HIT}`, { who: 'them' }),
  S('fear', '(attack|attacks|attacked|threatens|threatened|hits|pins|pinned|chases|chased|targets) (me|my|the|on my|against)', { who: 'them' }),
  S('fear', '(takes?|win|wins|grabs?|eats?) my', { who: 'them', weak: true }),
  S('fear', '(i |to |had to |have to |must |gotta |wanted to |want to )(\\w+ )?(protect|defend|save|guard|cover|rescue|secure|unpin)|(protecting|defending|saving|guarding) (my|me|the|against|from)|(run|ran|running|get|got|getting|move|moved|moving|bring|brought) (it |him |her |my \\w+ )?(away|out of (danger|there|the way|the attack|check|the pin))|stop (his|him|her|them|the|that) ?(\\w+ )?(threat|attack|mate|checkmate|idea|plan)?|(avoid|prevent|escape|dodge)|before (something|anything) (happens|bad)|had to (defend|move|react|do something|protect|save)'),
  S('fear', 'my \\w+ (was|is|were|are|got|gets) (being )?(attacked|threatened|hit|pinned|hanging|in danger|in trouble|under attack|loose|free|unprotected|undefended)|(i was|i am|im|me|my king|my queen|we were) (\\w+ )?(under attack|in danger|in trouble)'),
  // ----- something to win -----
  S('win', `free ${THING}|for free|(want|wanted|like|try|trying|tried|hoped|hoping|going|gonna|wish) (to |for )?(\\w+ )?(win|winning) ${THING}|win(ning)? (a|an|the|his|her|their|that|this|back|some|one|my \\w+ back) ?(\\w+ )?(pawn|knight|bishop|rook|queen|piece|material|exchange|game|tempo|time)?|win ${THING}|win (some )?(time|tempo)|(get|got|have|want|wanted|take|takes) (my (pawn|piece|knight|bishop|queen|rook)|it|him) back|trap (her|him|it|the|his)|(she|he|they|shes|hes|theyre|his \\w+|her) (is |was |are )?(in trouble|in danger|trapped)|(pawn|piece|knight|bishop|rook|exchange) up|two (things|threats|flies|birds|pieces) (with|in|at) (one|once|the same)|(a |this |my )?(trick|combination|tactic)|make (him|her|them) pay|(set|setting) (a |up a )?trap|a trap for`),
  S('win', `(want|wanted|like|try|trying|tried|hoped|hoping|going|gonna|idea was|plan was|then|next|can|could|will|ill|would|so) (to )?(i )?(can |could |will )?(just )?${HIT}`, { who: 'me' }),
  S('win', '(want|wanted) (the|his|her|that|this|a|some|my) (pawn|piece|knight|bishop|rook|queen|mate|checkmate|fork|check|trick|combination|attack)( back)?|(go|going|went|play|playing|played|looking|look|hoping|hoped) for (the |a |an )?(mate|checkmate|win|attack|king|fork|trick|tactic|pawn|queen|kill)'),
  S('win', '(attack|attacked|attacking|threaten|threatened|threatening|hit|hitting|fork|forking|chase|chasing) (his|her|their|the|him|it|on|f7|f2|with)', { who: 'me' }),
  S('win', '(take|took|taking|eat|ate|grab|grabbed|sac|sacrifice|sacrificed) (it|him|her|the|his|that|this|a|on|queen|pawn)', { who: 'me', weak: true }),
  S('win', '(has|had|have|with) no (protection|defen[cs]e|defender|guard)|(nobody|nothing|noone) (was )?(protects|protected|defends|defended|guards|guarded|covers|protecting|defending|guarding)|(isnt|wasnt|not) (protected|defended|guarded|covered)|unprotected|undefended|hanging|(for|on) (the )?mate|mate (in|on|next)|checkmate', { weak: true }),
  // ----- a quiet plan -----
  S('plan', '(develop|developing|developed|development)|king (is |was |to |in |into )?(safe|safety)|(control|controlling|occupy|occupying|hold|holding|fight for|take|taking) (the |more |some )?(center|centre|middle|space)|(in|into|to|for|over|of) the (center|centre|middle)|more space|(better|good|nice|beautiful|active|great|strong|perfect) (square|place|position|diagonal|file|post)|(improve|improving|activate|activating|centralize|reposition|regroup|connect|connecting) (my|the)?|(bring|get|getting|bringing|put|putting) (my |the |a |all |out )?(\\w+ )?(knight|knights|bishop|bishops|rook|rooks|queen|pieces?) (out|into|in the game|on a|on the|to a|behind|active|on)|(bishop|bishops|rook|rooks|knight|knights|pieces) (can |could |to |then )?(also )?(come|comes|came|get|gets|join|joins)( also)? (out|into|in)|open(ing|ed)? (up )?(everything|the |a |my |his )?(file|diagonal|center|centre|position|line|lines|game)|open everything|prepar(e|ing|ed)|normal (game|move|stuff|thing|chess)|solid|structure|next (was|thing|on my list)|on my list|the next one|strategy|(like|wanted|want|going|better|nice|easy|just) to (trade|exchange|swap)|(change|swap|trade|exchange|trading|exchanging) (some |the |a few |all |our |a couple of )?(pieces|queens|rooks|knights|bishops|everything|down|off)|(make|keep) (it|things) (simple|simpler|calm|quiet|easy)|simplify|(calm|quiet|simple) (game|position|plan)|make (room|space|luft)|waiting move|(the|my) (plan|strategy|idea) (was|is) (to )?'),
  S('plan', 'castl(e|es|ing|ed)'),
  S('plan', '(center|centre|middle|space|safety first)', { weak: true }),
];

/** What he denies says nothing: "I wasn't worried", "not in a hurry". */
const DENIED = /\b(worried|scared|afraid) (?=(about|of) nothing\b)|\b(not|wasnt|isnt|werent|never|didnt|dont|no|nothing) (\w+ ){0,2}?(worried|worry|scared|afraid|nervous|panic|in a hurry|hurry|fast|rushed|rushing|attacking anything|win anything|to win|to attack|a trap|a trick)( at all| about anything| of anything)?\b/g;

/** Who does what stands at `at`: the last one named before it. */
function doer(t: string, at: number, e: Ear, before: 'me' | 'them' | null): 'me' | 'them' | null {
  const my = e.me === 'white' ? 'white' : 'black';
  const who = (w: string): 'me' | 'them' => (/^(i|im|ive|id|ill|we)$/.test(w) || w === my ? 'me' : 'them');
  const head = t.slice(0, at);
  const named = [...head.matchAll(/\b(i|im|ive|id|ill|we|he|hes|hed|hell|she|shes|they|theyre|theyd|theyll|white|black|opponent|guy|somebody|someone|everybody|nobody|noone)\b/g)].at(-1);
  if (named && /^no/.test(named[1])) return null;
  if (named) return who(named[1]);
  const thing = /\b(my|his|her|their) (\w+ )?(pawn|knight|bishop|rook|queen|king|pieces?)\b/.exec(head);
  if (thing) return thing[1] === 'my' ? 'me' : 'them';
  return before;
}

export interface MindRead { mind: Mind; sure: boolean; uci?: string; reply?: string }

const only = (r: Reading): string | undefined => (r.what === 'move' && !r.other && r.moves.length === 1 ? r.moves[0] : undefined);
/** The one move he names on this board, over all stretches. Two different ones: none. */
function oneMove(parts: Part[], text: string, b: MoveBoard | null): string | undefined {
  if (!b) return undefined;
  const read = parts.map((p) => readMove(p.t, b)).filter((r) => only(r));
  // "I hit the queen and then I eat the pawn": the hit was the move he played, the next one is what he takes
  if (read.length && read.every((r) => r.loose) && parts.length > 1 && /\b(eat|take|grab|win|get|snatch|capture)s? (the|his|her|that|this|a|on)\b/.test(parts.map((p) => p.t).join(', '))) return undefined;
  const all = new Set((read.some((r) => !r.loose) ? read.filter((r) => !r.loose) : read).map((r) => only(r)!));
  return all.size === 1 ? [...all][0] : all.size ? undefined : only(readMove(text, b));
}

const SAW = /^.*?\b(see|saw|seen|noticed?|spot|spotted|reali[sz]ed?|look at|looked at|looking at|considered?|expect|expected|expecting|aware( of)?|think (about|of)|calculated?|count|counted|missed|overlooked|oversaw|forgot( about| that| the)?|into|for)\b/;

export function mindIn(text: string, t: string, parts: Part[], e: Ear): MindRead | null {
  const m = e.m!;
  const plan = planBoard(m), fear = fearBoard(m);
  const boards = {
    plan: plan ? { fen: plan, me: e.me, last: m.uci.slice(2, 4), threats: true } : null,
    fear: fear ? { fen: fear, me: e.me, ...(m.prev ? { last: m.prev.uci.slice(2, 4) } : {}), threats: true } : null,
    reply: { fen: askBoard(m), me: e.me, last: m.uci.slice(2, 4), threats: m.ask === 'threat' },
  };

  // ----- the signs -----
  const found: { mind: Mind; k: number; lead: string; weak: boolean }[] = [];
  let before: 'me' | 'them' | null = null;
  parts.forEach((p, k) => {
    const s = p.t.replace(DENIED, ' ').replace(/\s+/g, ' ').trim();
    const had = new Set<Mind>();
    // "I wasn't scared of her": so it looked safe to him
    if (/\b(wasnt|not|never|isnt) (\w+ ){0,2}?(worried|scared|afraid|nervous)\b/.test(p.t)) { found.push({ mind: 'safe', k, lead: p.lead, weak: true }); had.add('safe'); }
    for (const sign of SIGNS) {
      if (had.has(sign.mind) && sign.weak) continue;
      for (const x of s.matchAll(sign.re)) {
        if (sign.who && doer(s, x.index, e, before) !== sign.who) continue;
        // his move was castling itself: the word alone only names it
        const own = /^castl/.test(x[0]) && /^e[18][gc][18]$/.test(m.uci);
        // "my knight was hanging" is a worry, "his knight was hanging" is something to win
        if (sign.mind === 'win' && sign.weak && /^(hanging|unprotected|undefended|isnt|wasnt|not|nobody|nothing)/.test(x[0]) && /\bmy \w+ (\w+ ){0,3}$/.test(s.slice(0, x.index))) { found.push({ mind: 'fear', k, lead: p.lead, weak: false }); had.add('fear'); break; }
        const old = found.find((f) => f.mind === sign.mind && f.k === k);
        if (old) old.weak = old.weak && (!!sign.weak || own); else found.push({ mind: sign.mind, k, lead: p.lead, weak: !!sign.weak || own });
        had.add(sign.mind);
        break;
      }
    }
    before = doer(s, s.length, e, before);
  });
  // "that the pawn stands there for free, I didn't see it": he did not see what there was to win
  const blind = (k: number): boolean => found.some((f) => f.mind === 'unseen' && f.k === k) && !/\b(want|wanted|going|gonna|tried|trying|hoped|idea|plan)\b/.test(parts[k].t);
  const strong = found.filter((f) => !f.weak && !(f.mind === 'win' && blind(f.k)));

  // ----- nothing said but a move, or what was taken -----
  if (!strong.length) {
    const uci = oneMove(parts, text, boards.plan);
    if (uci && uci !== m.uci && boards.plan && !found.some((f) => f.mind === 'fear')) {
      const c = load(boards.plan.fen);
      const mv = c && playUci(c, uci);
      const wins = !!mv && (!!mv.captured || /[+#]/.test(mv.san));
      return { mind: wins ? 'win' : 'plan', sure: count(t) <= 14, uci };
    }
    const took = load(m.fenBefore)?.get(m.uci.slice(2, 4) as never);
    const name = took && ({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const)[took.type];
    if (name && new RegExp(`^(the |a |his |that |for the |just |to )*(take |took |taking |win )?(the |a |his |that )*${name}( back)?$`).test(t)) return { mind: 'win', sure: true };
    if (!found.length) return null;
    const w = found.find((f) => f.mind !== 'unseen') ?? found[0];
    // one leaning and a short sentence: "I just take it"
    const one = new Set(found.map((f) => f.mind)).size === 1;
    return { mind: w.mind, sure: one && w.mind === 'win' && !!took && count(t) <= 9 };
  }

  // ----- which of them leads -----
  const kinds = new Set(strong.map((f) => f.mind));
  const felt = /\b(afraid|scared|worried|nervous|panic(ked)?|dare)\b/.test(t.replace(DENIED, ' ')) && kinds.has('fear');
  const aims = strong.filter((f) => f.mind !== 'unseen' && f.mind !== 'fast');
  const last = aims.filter((f) => /^but/.test(f.lead)).at(-1);
  const mind = felt ? 'fear' as const : (last ?? aims[0] ?? strong[0]).mind;
  const others = [...kinds].filter((k) => k !== mind && k !== 'unseen');
  const clear = !others.length || (!!last && others.length === 1) || (felt && others.every((k) => k === 'safe' || k === 'plan'));
  const alone = others.length === 0;
  // a long story has more than one thing in it: he is asked, or the coach's AI hears it (graded on 200 sentences the rules had
  // never seen: up to 14 words nearly always right, from 28 on wrong two times out of three)
  const isSure = clear && count(t) <= (alone ? 14 : 10);

  // ----- the move he had in mind, or feared, or did not see -----
  const unseen = parts.filter((_, k) => strong.some((f) => f.mind === 'unseen' && f.k === k));
  const rest = parts.filter((p) => !unseen.includes(p));
  let uci: string | undefined, reply: string | undefined;
  if (mind === 'win' || mind === 'plan') uci = oneMove(rest, rest.map((p) => p.t).join(', '), boards.plan);
  if (mind === 'fear') uci = oneMove(rest, rest.map((p) => p.t).join(', '), boards.fear);
  if (unseen.length) {
    const after = unseen.map((p) => ({ ...p, t: p.t.replace(SAW, '').trim() })).filter((p) => p.t);
    // "what I didn't see is that the horse can jump into f7": it may come in the next stretch
    reply = after.length ? oneMove(after, after.map((p) => p.t).join(', '), boards.reply) : undefined;
    if (!reply && mind === 'unseen') reply = oneMove(rest, rest.map((p) => p.t).join(', '), boards.reply);
  }
  // it is the move he played himself, not a next one, and not the better one he is to find
  if (uci === m.uci) uci = undefined;
  if (reply === m.uci && m.ask === 'move') reply = undefined;
  return { mind, sure: isSure, ...(uci ? { uci } : {}), ...(reply ? { reply } : {}) };
}
