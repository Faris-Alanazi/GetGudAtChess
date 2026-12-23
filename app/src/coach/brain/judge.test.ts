import { describe, expect, it } from 'vitest';
import { engine, moment, SLIPS, step, type Slip } from './fixture';
import { askBoard, fearBoard, hintSquare, judgeAnswer, judgeFear, judgePlan, lastMove, planBoard, solution, writeMove } from './judge';

/** The bishop on g4 attacks the knight on f3. */
const HANGING = SLIPS.ignored.fen;
const passed = (fen: string) => fen.replace(/ w /, ' b ').replace(/ - 0 1$/, ' - 0 1');

describe('how a move is written', () => {
  it('three dots for Black', () => {
    expect(writeMove(HANGING, 'f3d4')).toBe('Nd4');
    expect(writeMove(passed(HANGING), 'g4f3')).toBe('...Bxf3');
  });
});

describe('"I was worried about this move"', () => {
  it('a real threat that his move did not stop', async () => {
    const m = moment(SLIPS.ignored);
    const look = engine(
      [step(fearBoard(m)!, 'g4f3'), ['e1f2', 'f3h5'], -300],
      [step(m.fenAfter, 'g4f3'), ['f1f2', 'f3h5'], -300],
    );
    const v = (await judgeFear(m, 'g4f3', look))!;
    expect(v).toMatchObject({ thinking: 'half_stopped', uci: 'g4f3', start: fearBoard(m) });
    expect(v.say).toBe('You were right to worry: ...Bxf3 would have won a knight. But Kf1 did not stop it.');
    expect(v.reply).toBeUndefined();
  });
  it('a real threat that his move did stop: something else went wrong', async () => {
    // the knight runs from the bishop to a square where the king takes it
    const m = moment({ ...SLIPS.ignored, uci: 'f3d2', refutation: ['e8e7'], best: ['f3e5', 'g4e6'] }, { kind: 'unsafe' });
    const look = engine([step(fearBoard(m)!, 'g4f3'), ['e1f2', 'f3h5'], -300], [step(m.fenAfter, 'g4f3'), ['d2f3', 'e8e7'], 400]);
    const v = (await judgeFear(m, 'g4f3', look))!;
    expect(v.thinking).toBe('other_danger');
    expect(v.say).toBe('You were right to worry: ...Bxf3 would have won a knight. And Nd2 did stop it. The trouble is what else it let them do.');
  });
  it('he stopped the threat, and missed a chance: nothing was let through', async () => {
    const m = moment({ ...SLIPS.ignored, fen: '4k3/8/8/7r/6b1/5N2/8/4K3 w - - 0 1', uci: 'f3d4', refutation: ['e8e7'], best: ['f3h4', 'h5h4'], before: 50, after: 38 }, { kind: 'better' });
    const v = (await judgeFear(m, 'g4f3', engine([step(fearBoard(m)!, 'g4f3'), ['e1f2', 'f3e4'], -850], [step(m.fenAfter, 'g4f3'), ['d4f3', 'e8e7'], 0])))!;
    expect(v.say).toBe('You were right to worry: ...Bxf3 would have won a knight. And Nd4 did stop it. But you had something better.');
  });
  it('a check in between only puts it off', async () => {
    // the queen aims at the rook in the corner; Black gives a check first, and the rook falls one move later
    const m = moment({ fen: '2b1k2r/8/8/8/3Q4/8/5PPP/5K2 b k - 0 1', uci: 'c8a6', refutation: ['f1g1', 'e8e7', 'd4h8'], best: ['h8f8', 'd4a7'], before: 40, after: 15 });
    const start = fearBoard(m)!;
    const v = (await judgeFear(m, 'd4h8', engine([step(start, 'd4h8'), ['e8d7', 'h8e5'], -900])))!;
    expect(v).toMatchObject({ thinking: 'half_stopped' });
    expect(v.say).toBe('You were right to worry: Qxh8+ would have won a rook. But ...Ba6+ only put it off.');
  });
  it('a piece that is only traded a little later was not lost: his move did stop it', async () => {
    // the queen goes to d6 and guards the bishop on b4; the knights are traded on c6, and later the pawn there falls
    const m = moment({
      fen: 'r2qk2r/pp3pp1/2n1pn1p/4N1B1/Qb1pP1P1/3P3P/PP2KP2/R4B1R b kq - 1 15', uci: 'd8d6', best: ['h6g5', 'e5c6', 'b7c6', 'a4b4'],
      refutation: ['g5f6', 'g7f6', 'e5c6', 'b7c6', 'a1c1', 'e8g8', 'c1c6', 'd6b8'], before: 68, after: 48,
    }, { kind: 'unsafe' });
    const look = engine([step(fearBoard(m)!, 'e5c6'), ['b7c6', 'a4b4', 'a8b8'], -300], [step(m.fenAfter, 'e5c6'), ['b7c6', 'g5f6', 'g7f6'], -10]);
    const v = (await judgeFear(m, 'e5c6', look))!;
    expect(v.say).toBe('You were right to worry: Nxc6 would have won a bishop. And ...Qd6 did stop it. The trouble is what else it let them do.');
  });
  it('the feared take can still be played, but it is a trade now: the score is down for another reason', async () => {
    const m = moment({ fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4PP2/2N5/PPPP2PP/R1BQKBNR b KQkq - 0 3', uci: 'b8c6', refutation: ['f4e5', 'c6e5', 'd2d4', 'e5g6'], best: ['d7d5', 'f4e5'], before: 52, after: 38 }, { kind: 'better' });
    const look = engine([step(fearBoard(m)!, 'f4e5'), ['f6g8', 'g1f3'], -150], [step(m.fenAfter, 'f4e5'), ['c6e5', 'd2d4', 'e5g6'], -120]);
    const v = (await judgeFear(m, 'f4e5', look))!;
    expect(v.say).toBe('You were right to worry: fxe5 would have won a pawn. And ...Nc6 did stop it. But you had something better.');
  });
  it('where the board does not show what his move did about it, the coach says only that the worry was right', async () => {
    // the pawn takes one knight, and the rook in the corner still falls to the other one: two knights for a rook
    const m = moment({ fen: 'r2qk2r/ppp3p1/3pp2p/4p3/4P1n1/2NPPN1P/PPn1Q1P1/R4RK1 w kq - 0 15', uci: 'h3g4', refutation: ['c2a1', 'f1a1', 'd8d7'], best: ['e2c2', 'g4f6'], before: 95, after: 70 }, { kind: 'chance' });
    const look = engine([step(fearBoard(m)!, 'c2a1'), ['h3g4', 'a1c2', 'e2c2'], 150], [step(m.fenAfter, 'c2a1'), ['f1a1', 'd8d7'], 230]);
    const v = (await judgeFear(m, 'c2a1', look))!;
    expect(v.say).toBe('You were right to worry: ...Nxa1 would have hurt you. But you had something better.');
    expect(v.thinking).toBeUndefined();
  });
  it('the feared move wins a pawn and little more: the worry was small, and nobody says that nothing is lost', async () => {
    const m = moment({ fen: '4k3/8/8/3b4/8/8/P4N2/4K3 w - - 0 1', uci: 'e1e2', refutation: ['d5a2', 'f2d3'], best: ['a2a4', 'd5b3'], before: 60, after: 45 }, { kind: 'better' });
    const v = (await judgeFear(m, 'd5a2', engine([step(fearBoard(m)!, 'd5a2'), ['e1d2', 'a2f7'], 50])))!;
    expect(v.say).toBe('...Bxa2 would have won a pawn, but that was a small worry: you answer Kd2. There was something bigger on the board.');
    expect(v.thinking).toBeUndefined();
  });
  it('no threat at all: says what he answers, and what the worry cost', async () => {
    const m = moment(SLIPS.intoTake);
    const start = fearBoard(m)!;
    const look = engine([step(start, 'e8e7'), ['f3d4', 'e7f7'], 100]);
    const v = (await judgeFear(m, 'e8e7', look))!;
    expect(v).toMatchObject({ thinking: 'imagined', reply: { uci: 'f3d4' } });
    expect(v.say).toBe('...Ke7 was no threat. You answer Nd4 and nothing is lost. You spent Ne5 on something that wasn\'t there.');
  });
  it('the move he feared loses something for them', async () => {
    const m = moment({ ...SLIPS.intoTake, fen: '4k3/8/3p4/6n1/8/5N2/8/4K3 w - - 0 1', uci: 'e1e2', refutation: ['g5f3', 'e2f3'], best: ['f3g5'], before: 80, after: 50 });
    const start = fearBoard(m)!;
    const look = engine([step(start, 'g5e4'), ['f3d4', 'e4c5'], 100], [step(start, 'd6d5'), ['f3g5', 'e8e7', 'g5f3'], 500]);
    const v = (await judgeFear(m, 'd6d5', look))!;
    expect(v).toMatchObject({ thinking: 'imagined' });
    expect(v.say).toContain('...d5 was no threat. You answer Nxg5 and win a knight.');
  });
  it('checkmate was the threat', async () => {
    // Black's rook mates on e1 as soon as it is Black's turn
    const m = moment({ ...SLIPS.mate, uci: 'h2h3', refutation: ['e8e2'], best: ['g2g3', 'e8e2'], fen: '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1', before: 40, after: 20 });
    const v = (await judgeFear(m, 'e8e1', engine([step(m.fenAfter, 'e8e1'), ['g1h2', 'e1e2'], -50])))!;
    expect(v.say).toContain('You were right to worry: ...Re1# would have been checkmate.');
    expect(v.thinking).toBe('other_danger');
  });
  it('a move that cannot be played gives no verdict, and in check there is nothing to show', async () => {
    const m = moment(SLIPS.ignored);
    expect(await judgeFear(m, 'g4b8', engine())).toBeNull();
    const inCheck = moment({ fen: '4k3/8/8/8/8/8/8/r1B1K3 w - - 0 1', uci: 'e1d2', refutation: ['a1a2', 'd2e3'], best: ['e1f2'], before: 50, after: 30 });
    expect(fearBoard(inCheck) === null || fearBoard(inCheck)!.includes(' b ')).toBe(true);
  });
});

describe('"I wanted to play this next"', () => {
  /** The knight goes to d5 to fork on c7 next. */
  const PLAN: Slip = { fen: 'r3k3/8/8/8/1N6/8/8/4K3 w - - 0 1', uci: 'b4d5', refutation: ['a8d8', 'd5e3'], best: ['b4c6', 'a8a6'], before: 60, after: 40 };
  it('a real idea that needed one more move: hope', async () => {
    const m = moment(PLAN);
    const look = engine([step(planBoard(m)!, 'd5c7'), ['e8d7', 'c7a8', 'd7c8'], -700]);
    const v = (await judgePlan(m, 'd5c7', look))!;
    expect(v).toMatchObject({ thinking: 'hope', uci: 'd5c7', start: planBoard(m) });
    expect(v.say).toBe('A real idea: Nc7+ would have won a rook. But it was their turn first.');
  });
  it('a real idea that was there already: late', async () => {
    const m = moment(SLIPS.fork);
    const look = engine([step(planBoard(m)!, 'b5c7'), ['e8d7', 'c7a8', 'd7c8'], -700]);
    const v = (await judgePlan(m, 'b5c7', look))!;
    expect(v.thinking).toBe('late');
    expect(v.say).toBe('A real idea: Nc7+ would have won a rook. And it was there already: you could have played it right away, instead of Ke2.');
  });
  it('an idea that loses even with a free move', async () => {
    const m = moment({ ...SLIPS.intoTake, uci: 'e1e2', refutation: ['e8e7'], best: ['f3d4', 'e8e7'], before: 60, after: 45 });
    const look = engine([step(planBoard(m)!, 'f3e5'), ['d6e5', 'e2e3', 'e8e7'], 500]);
    const v = (await judgePlan(m, 'f3e5', look))!;
    expect(v).toMatchObject({ thinking: 'empty', reply: { uci: 'd6e5' } });
    expect(v.say).toBe('Even with a free move, Ne5 does not work: they answer ...dxe5 and win a knight.');
  });
  it('an idea that wins nothing', async () => {
    const m = moment(PLAN);
    const look = engine([step(planBoard(m)!, 'd5f4'), ['a8a1', 'e1d2'], 200]);
    const v = (await judgePlan(m, 'd5f4', look))!;
    expect(v.thinking).toBe('empty');
    expect(v.say).toBe('Even with a free move, Nf4 wins nothing: they answer ...Ra1+.');
  });
  it('the idea was checkmate', async () => {
    const m = moment({ fen: '6k1/5ppp/8/8/8/8/R7/4K3 w - - 0 1', uci: 'a2b2', refutation: ['h7h6'], best: ['a2a8'], before: 100, after: 80 });
    const v = (await judgePlan(m, 'b2b8', engine()))!;
    expect(v).toMatchObject({ thinking: 'hope' });
    expect(v.say).toBe('Rb8# would have been checkmate, good eye. But it was their turn first.');
  });
});

describe('the question on the board', () => {
  it('stands on the right position', () => {
    expect(askBoard(moment(SLIPS.intoTake))).toBe(moment(SLIPS.intoTake).fenAfter);
    expect(askBoard(moment(SLIPS.ignored)).split(' ')[1]).toBe('b');
    expect(askBoard(moment(SLIPS.ignored)).split(' ')[0]).toBe(SLIPS.ignored.fen.split(' ')[0]);
    expect(askBoard(moment(SLIPS.freePiece))).toBe(SLIPS.freePiece.fen);
  });

  describe('what do they play?', () => {
    const m = moment(SLIPS.intoTake);
    it('the move that takes', async () => {
      const f = (await judgeAnswer(m, 'd6e5', engine([step(m.fenAfter, 'd6e5'), ['e1e2', 'e8e7'], -500])))!;
      expect(f).toMatchObject({ how: 'yes', say: '...dxe5. That wins a knight.' });
    });
    it('a move that does nothing: he hears what he answers', async () => {
      const f = (await judgeAnswer(m, 'e8e7', engine([step(m.fenAfter, 'e8e7'), ['e5f3', 'e7f7'], 200])))!;
      expect(f).toMatchObject({ how: 'no', reply: { uci: 'e5f3' } });
      expect(f.say).toBe('After ...Ke7 you play Nf3 and nothing is lost.');
    });
    it('a move that gives him something', async () => {
      const f = (await judgeAnswer(m, 'd6d5', engine([step(m.fenAfter, 'd6d5'), ['e5c6', 'e8d7'], 230])))!;
      expect(f.how).toBe('no');
    });
    it('his own move took something: that is what the piece cost them', async () => {
      const x = moment({ ...SLIPS.intoTake, fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1' });
      const f = (await judgeAnswer(x, 'd6e5', engine([step(x.fenAfter, 'd6e5'), ['e1e2', 'e8e7'], -500])))!;
      expect(f).toMatchObject({ how: 'yes', say: '...dxe5. That wins a knight for a pawn.' });
    });
    it('a piece that is only taken back is not won', async () => {
      const x = moment({ ...SLIPS.intoTake, fen: '4k3/8/3p4/4b3/8/5N2/8/4K3 w - - 0 1' }, { ask: 'reply' });
      const f = (await judgeAnswer(x, 'd6e5', engine([step(x.fenAfter, 'd6e5'), ['e1e2', 'e8e7'], -100])))!;
      expect(f).toMatchObject({ how: 'yes', say: '...dxe5.' });
    });
    it('a quiet answer to a take: the pawn he won first counts too', async () => {
      const x = moment({ fen: '4k3/8/8/1pp5/8/p1N5/8/2B1K3 w - - 0 1', uci: 'c1a3', refutation: ['b5b4', 'c3d5', 'b4a3', 'e1d2'], best: ['c3b5', 'e8d7'], before: 70, after: 45 }, { ask: 'reply' });
      const f = (await judgeAnswer(x, 'b5b4', engine([step(x.fenAfter, 'b5b4'), ['c3d5', 'b4a3', 'e1d2'], 0])))!;
      expect(f).toMatchObject({ how: 'yes', say: '...b4. That wins a bishop for a pawn.' });
    });
    it('checkmate needs no engine', async () => {
      const x = moment(SLIPS.mate);
      expect(await judgeAnswer(x, 'e8e1', engine())).toMatchObject({ how: 'yes', say: '...Re1# is checkmate.' });
    });
    it('a move nobody can play', async () => {
      expect(await judgeAnswer(m, 'd6d2', engine())).toBeNull();
    });
  });

  describe('what are they threatening?', () => {
    const m = moment(SLIPS.ignored);
    const board = askBoard(m);
    const threat = [board, ['g4f3', 'e1f2', 'f3h5'], 300] as [string, string[], number];
    it('the capture that was there all the time', async () => {
      const f = (await judgeAnswer(m, 'g4f3', engine(threat, [step(board, 'g4f3'), ['e1f2', 'f3h5'], -300])))!;
      expect(f).toMatchObject({ how: 'yes', say: '...Bxf3. That wins a knight.' });
    });
    it('a move that threatens nothing', async () => {
      const f = (await judgeAnswer(m, 'g4e6', engine(threat, [step(board, 'g4e6'), ['f3d4', 'e6f7'], 0])))!;
      expect(f).toMatchObject({ how: 'no', say: 'After ...Be6 you play Nd4 and nothing is lost.' });
    });
    it('the solution is that capture', async () => {
      expect(await solution(m, engine())).toBe('g4f3');
    });
    it('the solution is never called wrong, even when the engine sees little in it', async () => {
      const x = moment({ ...SLIPS.ignored, fen: '4k3/8/8/8/6b1/5N2/r7/4K2R w - - 0 1' });
      const on = askBoard(x), right = (await solution(x, engine()))!;
      const look = engine([on, ['a2a1', 'e1f2', 'a1h1'], 600], [step(on, right), ['h1h8', 'e8d7', 'h8h7'], 0]);
      expect(await judgeAnswer(x, right, look)).toMatchObject({ how: 'yes', say: '...Bxf3.' });
    });
  });

  describe('find the better move', () => {
    const m = moment(SLIPS.freePiece);
    it('the best move, and checkmate', async () => {
      expect(await judgeAnswer(m, 'c1h6', engine())).toMatchObject({ how: 'yes', say: 'Bxh6.' });
      expect(await judgeAnswer(moment(SLIPS.missedMate), 'e8e1', engine())).toMatchObject({ how: 'yes', say: '...Re1# is checkmate.' });
    });
    it('the move from the game again', async () => {
      expect(await judgeAnswer(m, 'e1e2', engine())).toMatchObject({ how: 'no', say: 'Ke2 is what you played in the game. Look for something else.' });
    });
    it('a move that is better, but not it', async () => {
      const f = (await judgeAnswer(m, 'c1e3', engine([step(m.fenBefore, 'c1e3'), ['h6f5', 'e3f4'], -330])))!;
      expect(f.how).toBe('near');
      expect(f.say).toBe('Be3 is better than what you played, but there is more in this position.');
    });
    it('a move that loses something says so', async () => {
      const f = (await judgeAnswer(m, 'c1g5', engine([step(m.fenBefore, 'c1g5'), ['h6f7', 'g5f4'], 20])))!;
      expect(f).toMatchObject({ how: 'no', reply: { uci: 'h6f7' } });
      expect(f.say).toBe('Bg5 is not it: they answer ...Nf7.');
    });
    it('another move that is just as strong', async () => {
      const f = (await judgeAnswer(moment({ ...SLIPS.freePiece, before: 90 }), 'c1d2', engine([step(m.fenBefore, 'c1d2'), ['h6g8', 'd2e3'], -590])))!;
      expect(f).toMatchObject({ how: 'yes' });
      expect(f.say).toBe('Bd2 is as good as the engine\'s own choice, Bxh6.');
    });
  });

  it('knows the move that led to a position of the lesson', () => {
    const m = moment({ ...SLIPS.intoTake, prev: { fen: '3k4/8/3p4/8/8/5N2/8/4K3 b - - 0 1', uci: 'd8e8' } });
    expect(lastMove(m, m.fenBefore)).toMatchObject({ uci: 'd8e8' });
    expect(lastMove(m, m.fenAfter)).toEqual({ fen: m.fenBefore, uci: 'f3e5' });
    expect(lastMove(m, step(m.fenAfter, 'd6e5'))).toEqual({ fen: m.fenAfter, uci: 'd6e5' });
    expect(lastMove(m, step(m.fenBefore, 'f3d4'))).toEqual({ fen: m.fenBefore, uci: 'f3d4' });
    expect(lastMove(m, step(m.fenBefore, 'e1e2'))).toBeUndefined();
  });

  it('a hint names the piece to look at', () => {
    expect(hintSquare(moment(SLIPS.freePiece))).toBe('c1');
    expect(hintSquare(moment(SLIPS.intoTake))).toBe('e5');
    expect(hintSquare(moment(SLIPS.ignored))).toBe('f3');
  });
  it('the solutions', async () => {
    expect(await solution(moment(SLIPS.intoTake), engine())).toBe('d6e5');
    expect(await solution(moment(SLIPS.fork), engine())).toBe('b5c7');
  });
});
