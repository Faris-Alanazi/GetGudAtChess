// The chess words he may ask about, each explained in one or two plain sentences. The same names as everywhere in the app
// (rush/themes.ts, eval/names.ts); "take", never "capture".

interface Word { name: string; /** How he may say it, after `plain` (small letters, no signs, short forms closed up). */ says: RegExp; means: string }

export const WORDS: Record<string, Word> = {
  discovered: { name: 'discovered attack', says: /\bdiscover(ed|y)\b( (attack|check))?/, means: 'A discovered attack: you move one piece away, and the piece behind it attacks.' },
  doubleCheck: { name: 'double check', says: /\bdouble check\b/, means: 'A double check: two pieces give check at once. Only a king move helps then.' },
  fork: { name: 'fork', says: /\bforks?\b/, means: 'A fork: one piece attacks two things at once, and only one of them can run.' },
  pin: { name: 'pin', says: /\b(pin|pins|pinned|pinning)\b/, means: 'A pin: a piece can\'t move, because something more valuable stands behind it.' },
  skewer: { name: 'skewer', says: /\bskewers?\b/, means: 'A skewer: the valuable piece is attacked first. When it moves away, the piece behind it gets taken.' },
  hanging: { name: 'hanging', says: /\b(hang|hangs|hanging|hung)\b/, means: 'A hanging piece can be taken for free, because nothing guards it.' },
  backRank: { name: 'back-rank checkmate', says: /\bbackrank( mates?)?\b/, means: 'A back-rank checkmate: the king stands on his own first row, and his own pawns block the way out.' },
  smothered: { name: 'smothered mate', says: /\bsmothered( mate)?\b/, means: 'A smothered mate: a knight gives check, and the king\'s own pieces leave him no square.' },
  stalemate: { name: 'stalemate', says: /\bstalemates?\b/, means: 'Stalemate: the side to move has no move and is not in check. The game is a draw, even when you are far ahead.' },
  checkmate: { name: 'checkmate', says: /\b(checkmate|mate)\b/, means: 'Checkmate: the king is attacked and can\'t get out of it. The game is over.' },
  enPassant: { name: 'en passant', says: /\benpassant\b/, means: 'En passant: a pawn goes two squares and lands beside your pawn. You may take it as if it had gone only one square, but only at once.' },
  castling: { name: 'castling', says: /\bcastl(ing|e)\b/, means: 'Castling: the king goes two squares to the side, and the rook jumps over him. It brings the king to safety and the rook into the game.' },
  promotion: { name: 'promotion', says: /\bpromot(ion|e|ing)\b/, means: 'Promotion: a pawn that reaches the last row becomes a new piece, nearly always a queen.' },
  zugzwang: { name: 'zugzwang', says: /\bzug ?zwang\b/, means: 'Zugzwang: you have to move, and every move makes it worse.' },
  opposition: { name: 'opposition', says: /\bopposition\b/, means: 'Opposition: the two kings face each other with one square between them. The one who has to move must step aside.' },
  passed: { name: 'passed pawn', says: /\bpassed( pawns?)?\b/, means: 'A passed pawn: no enemy pawn can stop it any more on its way to the last row.' },
  isolated: { name: 'isolated pawn', says: /\bisolated( pawns?)?\b|\bisolani\b/, means: 'An isolated pawn has no pawn of its own beside it, so only pieces can guard it.' },
  doubled: { name: 'doubled pawns', says: /\bdoubled( pawns?)?\b/, means: 'Doubled pawns: two of your pawns stand one behind the other and can\'t guard each other.' },
  outpost: { name: 'outpost', says: /\boutposts?\b/, means: 'An outpost: a square deep in their half where no pawn can chase your piece away.' },
  fianchetto: { name: 'fianchetto', says: /\bfianchett\w+\b/, means: 'A fianchetto: the bishop goes to the square in front of the knight\'s corner, like g2 or b7, and looks along the long diagonal.' },
  gambit: { name: 'gambit', says: /\bgambits?\b/, means: 'A gambit: you give a pawn in the opening to get your pieces out faster.' },
  sacrifice: { name: 'sacrifice', says: /\b(sacrifices?|sac|sacs)\b/, means: 'A sacrifice: you give something up on purpose, to get more back later.' },
  tempo: { name: 'tempo', says: /\b(tempo|tempi|tempos)\b/, means: 'A tempo is one move. You win a tempo when your move also makes them lose time, for example because it attacks something.' },
  initiative: { name: 'initiative', says: /\binitiative\b/, means: 'The initiative: you make the threats, and they have to answer.' },
  development: { name: 'development', says: /\bdevelop(ment|ing)\b/, means: 'Development: bringing your knights and bishops from their first squares into the game.' },
  centre: { name: 'the centre', says: /\bcent(er|re)\b/, means: 'The centre is the four squares in the middle: e4, d4, e5 and d5. From there a piece reaches the most.' },
  exchange: { name: 'the exchange', says: /\bthe exchange\b/, means: 'To win the exchange: you give a knight or a bishop and get a rook.' },
  trade: { name: 'trade', says: /\b(trades?|exchanges?|exchanging|trading)\b/, means: 'A trade: both sides take a piece of the same value.' },
  overloaded: { name: 'overloaded', says: /\boverload(ed)?\b/, means: 'An overloaded piece guards two things at once. Take one, and it can\'t guard the other any more.' },
  deflection: { name: 'deflection', says: /\b(deflect(ion|ing)?|decoy|distraction)\b/, means: 'A deflection: you force a guard to leave its post, and then you take what it guarded.' },
  removeDefender: { name: 'take away the guard', says: /\b(remov(e|ing) the (defender|guard))\b/, means: 'Taking away the guard: first you take the piece that protects, then what it protected.' },
  battery: { name: 'battery', says: /\bbatter(y|ies)\b/, means: 'A battery: two pieces on one line, one behind the other, so that the first one is backed up.' },
  between: { name: 'in-between move', says: /\b(zwischen\w*|intermezzo|in between move|desperado)\b/, means: 'An in-between move: before you take back, you play something stronger first, like a check.' },
  xray: { name: 'x-ray', says: /\bx ?ray\b/, means: 'An x-ray: a piece attacks or guards through another piece that stands in its way.' },
  openFile: { name: 'open file', says: /\b(half )?open files?\b/, means: 'An open file: a column without pawns. Rooks love it, because nothing stands in their way.' },
  diagonal: { name: 'diagonal', says: /\bdiagonals?\b/, means: 'A diagonal: the squares of one colour in a slanted line. Bishops and queens move along them.' },
  material: { name: 'material', says: /\bmaterial\b/, means: 'Material: what your pieces are worth together. Pawn 1, knight and bishop 3, rook 5, queen 9.' },
  winningChance: { name: 'winning chance', says: /\bwinning chances?\b|\beval(uation)?\b/, means: 'The winning chance says how likely you are to win from a position, from 0 to 100. At 50 it is even.' },
  blunder: { name: 'blunder', says: /\bblunders?\b/, means: 'A blunder: one move that gives away a lot, like a piece or a won game.' },
  inaccuracy: { name: 'inaccuracy', says: /\binaccurac(y|ies)\b/, means: 'An inaccuracy: a small slip. There was something a little better.' },
  threat: { name: 'threat', says: /\bthreats?\b/, means: 'A threat: what they would do next if you did nothing.' },
  tactic: { name: 'tactic', says: /\b(tactics?|combinations?)\b/, means: 'A tactic: a few forcing moves in a row that win something. Fork and pin are the most common ones.' },
  scholars: { name: 'the four-move mate', says: /\b(four move (mate|checkmate)|scholars?( mate)?)\b/, means: 'The four-move mate: queen and bishop both aim at f7, or f2 against you. A knight or a pawn on the right square stops it.' },
};

const ASK = /^(so |and |but |ok |okay |wait |coach |sorry |hey |um |uh )*(whats|what (is|was|are|does|do|did)|what|explain|define|tell me what|i (dont|didnt) (know|understand|get) what|do you know what|remind me what|meaning of|how does)\b/;
const REST = /^( ?(a|an|the|is|are|was|means?|again|exactly|please|coach|mean|you|do|did|by|with|that|this|it|word|in chess|called|actually|even|really|just|to))* ?$/;

/** The word he asks to have explained ("what's a pin?", "what does zugzwang mean?"). Null when he asks about the position. */
export function wordIn(plain: string): string | null {
  const lead = ASK.exec(plain);
  const tail = /\b(mean|means|meaning)\b/.test(plain);
  if (!lead && !tail) return null;
  const rest = lead ? plain.slice(lead[0].length) : plain;
  for (const [id, w] of Object.entries(WORDS)) {
    const m = w.says.exec(rest);
    if (!m) continue;
    // "what is the threat" and "what is my material" ask about the board; "what is a threat" asks about the word
    if (/^(threat|material|winningChance|castling|centre|checkmate)$/.test(id) && !tail && !/\b(a|an)\b/.test(rest) && !/^ ?(castling|material|checkmate|promotion)$/.test(rest)) continue;
    if (REST.test(rest.replace(w.says, ' ').replace(/\s+/g, ' '))) return id;
  }
  return null;
}
