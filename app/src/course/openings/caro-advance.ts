// The Caro-Kann Advance: you play White, 1.e4 c6 2.d4 d5 3.e5.
// Built from what players worldwide answer. Who learns the Caro-Kann here with Black answers 3.e5 with 3...c5, and so
// knows the structure from the other side. Against 3...Bf5 White plays 4.h4: the pawns hunt the bishop.
import type { CourseLine, CoursePlan, CourseTrap, OpeningDef } from '../types';
import { arrow, lineOf, m, square } from './write';

const CA = [
  m('e4', 'Pawn to the centre.'),
  m('c6', 'The Caro-Kann: they get ready for ...d5.', [arrow('c6', 'd5', 'red')]),
  m('d4', 'A second pawn in the centre.'),
  m('d5', 'They hit e4.', [arrow('d5', 'e4', 'red')]),
  m('e5', 'The Advance: push past and take space.'),
];

// ---------- 3...Bf5 (62%) ----------
const CA_BF5 = [...CA,
  m('Bf5', 'Their bishop comes out before the door shuts.'),
  m('h4', 'Get ready to hunt it with the g-pawn and the h-pawn.', [square('g4', 'green'), square('h5', 'green')]),
];
const CA_H6 = [...CA_BF5,
  m('h6', 'They make a hole for the bishop on h7.', [square('h7', 'red')]),
  m('g4', 'Hit the bishop.', [arrow('g4', 'f5', 'green')]),
];
const CA_H6_BH7 = [...CA_H6,
  m('Bh7', 'It hides on h7.'),
  m('e6', 'Give a pawn: if they take it, their king loses its cover.', [arrow('e6', 'f7', 'green')]),
];
const CA_H6_X = [...CA_H6_BH7,
  m('fxe6', 'They take.'),
  m('Bd3', 'Now their bishop is the only guard of g6. Trade it off.', [arrow('d3', 'h7', 'green')]),
];
const CA_H6_QD3 = [...CA_H6_X,
  m('Bxd3', 'They trade.'),
  m('Qxd3', 'Take back: your queen looks at g6. After 8...Qd6 play f4 first.', [arrow('d3', 'g6', 'green')]),
];
const CA_H5 = [...CA_BF5,
  m('h5', 'They stop your g-pawn.', [arrow('h5', 'g4', 'red')]),
  m('Bd3', 'Then trade their good bishop.', [arrow('d3', 'f5', 'green')]),
  m('Bxd3', 'They trade.'),
  m('Qxd3', 'The queen takes back and already stands well.'),
  m('e6', 'They open the way for the other bishop.'),
  m('Nf3', 'Knight out. Next: the bishop to g5, then castle.', [arrow('c1', 'g5', 'green')]),
];
const CA_E6_G4 = [...CA_BF5,
  m('e6', 'It looks natural, but now the bishop cannot go home to c8.'),
  m('g4', 'Hit the bishop.', [arrow('g4', 'f5', 'green')]),
];

// ---------- 3...c5 (25%) ----------
const CA_C5 = [...CA,
  m('c5', 'They hit your d4 pawn. You play this yourself with Black.', [arrow('c5', 'd4', 'red')]),
  m('dxc5', 'Take it. Now they have to win the pawn back.'),
];
const CA_C5_NC6 = [...CA_C5,
  m('Nc6', 'They hit e5.', [arrow('c6', 'e5', 'red')]),
  m('Nf3', 'Guard e5.', [arrow('f3', 'e5', 'green')]),
];
const CA_C5_BG4 = [...CA_C5_NC6,
  m('Bg4', 'They pin the knight that guards e5.', [arrow('g4', 'd1', 'red')]),
  m('c3', 'Get ready for b4: that keeps the extra pawn.', [arrow('c3', 'b4', 'green')]),
];
const CA_C5_B4 = [...CA_C5_BG4,
  m('e6', 'They hit c5 with the bishop.', [arrow('f8', 'c5', 'red')]),
  m('b4', 'Hold c5: you stay a pawn up. After 7...Nge7 or 7...a6 play Nbd2.', [arrow('b4', 'c5', 'green')]),
];

// ---------- 3...e6 (7%) ----------
const CA_E6 = [...CA,
  m('e6', 'A French set-up, one move behind: the c-pawn has already moved.'),
  m('Nf3', 'Knight out.'),
];

const ca = lineOf('caro-advance', 'white');
const CARO_ADVANCE: CourseLine[] = [
  // 3...Bf5 4.h4
  ca('caro-advance-h6-bxd3', [...CA_H6_QD3,
    m('Nf6', 'A knight comes out.'),
    m('Qg6+', 'Check, and the king has only one square.', [arrow('g6', 'e8', 'green')]),
    m('Kd7', 'It must walk into the open.'),
    m('Nf3', 'Knight out. Next it jumps to e5 with check.', [arrow('f3', 'e5', 'green')]),
  ]),
  ca('caro-advance-h6-kd7', [...CA_H6_QD3,
    m('Kd7', 'The king runs before the check comes.'),
    m('Nf3', 'Knight out. Next it jumps to e5 with check.', [arrow('f3', 'e5', 'green')]),
  ]),
  ca('caro-advance-h6-nf6', [...CA_H6_X,
    m('Nf6', 'They let you trade.', undefined, ['Nd7']),
    m('Bxh7', 'Take it: the only guard of g6 is gone.', [arrow('h7', 'g6', 'green')]),
    m('Nxh7', 'They take back.', undefined, ['Rxh7']),
    m('Qd3', 'The queen looks at g6 and hits the piece on h7.', [arrow('d3', 'g6', 'green'), arrow('d3', 'h7', 'green')]),
  ]),
  ca('caro-advance-h6-f6', [...CA_H6_BH7,
    m('f6', 'They leave the pawn alone.'),
    m('h5', 'Keep the wedge on e6, and take g6 away from their bishop. Next: the queen to e2.', [arrow('h5', 'g6', 'green'), square('e6', 'green')]),
  ]),
  ca('caro-advance-h6-be4', [...CA_H6,
    m('Be4', 'It jumps to e4 and hits your rook.', [arrow('e4', 'h1', 'red')]),
    m('f3', 'Hit it again.', [arrow('f3', 'e4', 'green')]),
    m('Bh7', 'Now it hides on h7.'),
    m('e6', 'The same push: give a pawn and open their king.', [arrow('e6', 'f7', 'green')]),
  ]),
  ca('caro-advance-h5', [...CA_H5,
    m('c5', 'They hit d4. After 7...Nd7, 7...Ne7 or 7...Be7 you play the same.', [arrow('c5', 'd4', 'red')], ['Nd7', 'Ne7', 'Be7']),
    m('Bg5', 'A fine home: their h-pawn has gone past and can never chase it away. Next: castle.', [square('g5', 'green')]),
  ]),
  ca('caro-advance-e6-be4', [...CA_E6_G4,
    m('Be4', 'It jumps to e4 and hits your rook.', [arrow('e4', 'h1', 'red')]),
    m('f3', 'Hit it again. If it goes back to g6, play h5: it has nowhere left to go.', [arrow('f3', 'e4', 'green')]),
  ]),
  ca('caro-advance-e6-bg6', [...CA_E6_G4,
    m('Bg6', 'It steps back to g6.'),
    m('h5', 'Hit it with the other pawn.', [arrow('h5', 'g6', 'green')]),
    m('Be4', 'It jumps to e4.'),
    m('f3', 'And again: it has no safe square left, so you win it.', [arrow('f3', 'e4', 'green')]),
  ]),
  // 3...c5 4.dxc5
  ca('caro-advance-c5-bg4', [...CA_C5_B4,
    m('Nxe5', 'Half of them take here, and it costs a piece.'),
    m('Qa4+', 'Check: your queen is out of the pin. If ...Qd7 blocks, play Bb5.', [arrow('a4', 'e8', 'green')]),
    m('Nc6', 'The knight goes back to block.'),
    m('b5', 'Hit the knight, and now your queen looks at their bishop too.', [arrow('b5', 'c6', 'green'), arrow('a4', 'g4', 'green')]),
  ]),
  ca('caro-advance-c5-bg4-a5', [...CA_C5_B4,
    m('a5', 'They hit your b-pawn.', [arrow('a5', 'b4', 'red')]),
    m('Bb5', 'Pin the knight and get ready to castle.', [arrow('b5', 'e8', 'green')]),
  ]),
  ca('caro-advance-c5-bg4-bxf3', [...CA_C5_B4,
    m('Bxf3', 'They trade.'),
    m('Qxf3', 'The queen takes back. If they take on e5, give check with Bb5.', [arrow('f1', 'b5', 'green')]),
  ]),
  ca('caro-advance-c5-nxe5', [...CA_C5_BG4,
    m('Nxe5', 'They take e5 and trust the pin. It is a mistake.'),
    m('Nxe5', 'Take back, and let them have your queen.'),
    m('Bxd1', 'They take her.'),
    m('Bb5+', 'Check: the only way to block it is with their queen.', [arrow('b5', 'e8', 'green')]),
    m('Qd7', 'The queen must step in.'),
    m('Bxd7+', 'Take her, with check.'),
    m('Kd8', 'The king steps aside.'),
    m('Kxd1', 'Take their bishop. You are two pieces up, and ...f6 wins only one back.'),
  ]),
  ca('caro-advance-c5-e6', [...CA_C5_NC6,
    m('e6', 'They want c5 back.', [arrow('f8', 'c5', 'red')]),
    m('Be3', 'Guard the pawn.', [arrow('e3', 'c5', 'green')]),
  ]),
  ca('caro-advance-c5-bxc5', [...CA_C5,
    m('e6', 'They want c5 back at once.', [arrow('f8', 'c5', 'red')]),
    m('Nf3', 'Let them have it, and bring a knight out.'),
    m('Bxc5', 'They take it.'),
    m('Bd3', 'Bishop out, then castle. It looks at h7.', [arrow('d3', 'h7', 'green')]),
  ]),
  // 3...e6 4.Nf3
  ca('caro-advance-e6-c5', [...CA_E6,
    m('c5', 'The same pawn moves a second time. After 4...Bb4+ you play c3 too.', [arrow('c5', 'd4', 'red')], ['Bb4+']),
    m('c3', 'Hold d4. After ...c5 it is the French Advance of this course, one move ahead.', [arrow('c3', 'd4', 'green')]),
  ]),
  ca('caro-advance-e6-nd7', [...CA_E6,
    m('Nd7', 'A quiet move. After almost any other you play the same.', undefined, ['Ne7', 'f6', 'h6', 'a6', 'Be7', 'g6']),
    m('Bd3', 'Bishop out, then castle. It looks towards h7.', [arrow('d3', 'h7', 'green')]),
  ]),
];

const PLANS: CoursePlan[] = [
  {
    title: 'Hunt the bishop with your pawns',
    text: 'Their bishop comes to f5 early. Your g-pawn and your h-pawn run at it. When ...e6 has shut its road home, it is lost.',
    moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'h4', 'e6', 'g4', 'Bg6', 'h5'],
    draw: [arrow('h5', 'g6', 'green'), square('g4', 'green')],
  },
  {
    title: 'Give a pawn, open their king',
    text: 'When the bishop hides on h7, push e6. If they take, only that bishop still covers g6. Trade it off, and your queen comes in there with check.',
    moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'h4', 'h6', 'g4', 'Bh7', 'e6', 'fxe6', 'Bd3', 'Bxd3', 'Qxd3'],
    draw: [arrow('d3', 'g6', 'green'), square('g6', 'green')],
  },
  {
    title: 'After ...c5: take, and keep it',
    text: 'They want the pawn on c5 back. Guard it with b4, and the c-pawn backs that one up. They spend moves on it while your pieces come out.',
    moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'c5', 'dxc5', 'Nc6', 'Nf3', 'Bg4', 'c3', 'e6', 'b4'],
    draw: [arrow('b4', 'c5', 'green'), arrow('c3', 'b4', 'green')],
  },
];

const TRAPS: CourseTrap[] = [
  {
    id: 'caro-advance-trap-bishop',
    title: 'The bishop with no way home',
    whose: 'yours',
    text: 'The pawn on e6 shut the road to c8. Your pawns on g4, f3 and h5 take one square after the other away, and the bishop can only sell itself for a pawn.',
    moves: [
      ...CA_BF5,
      m('e6', 'The mistake, and one in four players makes it: the bishop cannot go home any more.', [square('c8', 'red')]),
      m('g4', 'Hit the bishop.', [arrow('g4', 'f5', 'green')]),
      m('Be4', 'It jumps to e4 and hits your rook.', [arrow('e4', 'h1', 'red')]),
      m('f3', 'Hit it again.', [arrow('f3', 'e4', 'green')]),
      m('Bg6', 'It goes back.'),
      m('h5', 'Hit it with the last pawn: every square is covered.', [arrow('h5', 'g6', 'green')]),
      m('Bxh5', 'It takes a pawn before it dies.'),
      m('Rxh5', 'Take the bishop. You gave one pawn for it.'),
    ],
    mistake: 8,
  },
  {
    id: 'caro-advance-trap-pin',
    title: 'The pin that does not hold',
    whose: 'yours',
    text: 'They trusted the pin and took on e5. Your knight takes back, you give up the queen, and the bishop check on b5 wins theirs.',
    moves: [
      ...CA_C5_BG4,
      m('Nxe5', 'The mistake: the knight on f3 looks pinned, so the pawn looks free.', [arrow('g4', 'd1', 'red')]),
      m('Nxe5', 'Take back anyway, and leave your queen there.'),
      m('Bxd1', 'They take her.'),
      m('Bb5+', 'Check. Only their queen can block it.', [arrow('b5', 'e8', 'green')]),
      m('Qd7', 'She must.'),
      m('Bxd7+', 'Take her, with check.'),
      m('Kd8', 'The king steps aside.'),
      m('Kxd1', 'Take their bishop. You are two pieces up, and ...f6 wins only one back.'),
    ],
    mistake: 12,
  },
  {
    id: 'caro-advance-trap-mate',
    title: 'The square they gave away',
    whose: 'yours',
    text: 'After ...fxe6 and the bishop trade nobody guards g6. Their king could still run to d7, but their own knight went there: your queen gives check on g6, and it is mate.',
    moves: [
      ...CA_H6_QD3,
      m('Nd7', 'The mistake: a natural move, but it takes the last square from their own king.', [square('d7', 'red')]),
      m('Qg6#', 'Mate: nobody can take her or step in between.', [arrow('g6', 'e8', 'green')]),
    ],
    mistake: 16,
  },
];

export const OPENING: OpeningDef = {
  id: 'caro-advance', side: 'white', title: 'Caro-Kann Advance', start: '1.e4 c6 2.d4 d5 3.e5', main: false, style: 'attacking',
  idea: 'Push past, take space, and hunt their bishop with your pawns.',
  why: 'You play the Caro-Kann yourself with Black, so you know what they want: the bishop out to f5. Here you learn how to chase it, and it scores well.',
  careful: 'The pawns you push no longer guard your own king. When the hunt is over, bring your pieces out and castle on the other side.',
  reached: ['e4', 'c6', 'd4', 'd5', 'e5'],
  picture: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'h4', 'h6', 'g4'],
  plans: PLANS,
  traps: TRAPS,
  lines: CARO_ADVANCE,
};
