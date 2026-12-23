// What he says becomes the message in the field, and only "send" sends it. The pieces are written the way the listening service writes
// them (recorded speech, 23 December 2026).
import { describe, expect, it } from 'vitest';
import { EMPTY, beforeSend, heard, maySend, saying, shown, typed, type Box } from './box';

/** He says these pieces one after the other: what stands in the field then, and what was sent. */
function says(...pieces: string[]): { field: string; sent: string[] } {
  let b: Box = EMPTY;
  const sent: string[] = [];
  for (const p of pieces) {
    const r = heard(b, p);
    b = r.box;
    if (r.send !== null) sent.push(r.send);
  }
  return { field: shown(b), sent };
}

describe('"send"', () => {
  it('nothing goes off before he says it, however often he stops to think', () => {
    const talk = ['Why is my bishop bad here?', 'I mean...', 'I thought I could just take the pawn on e5.'];
    expect(says(...talk)).toEqual({ field: talk.join(' '), sent: [] });
    expect(says(...talk, 'Send.')).toEqual({ field: '', sent: [talk.join(' ')] });
  });

  it('at the end of a sentence, and with the small words people put round it', () => {
    for (const [piece, message] of [
      ['What should I play instead? Send it.', 'What should I play instead?'],
      ['What should I play instead send', 'What should I play instead'],
      ['Is that good for White? Okay, send.', 'Is that good for White?'],
      ['Is that good for White, okay send it now please.', 'Is that good for White'],
      ['Show me the best move. All right, send the message.', 'Show me the best move.'],
      ['Show me the best move! Send that, thank you.', 'Show me the best move!'],
      ['I play knight to F5 and then... Send.', 'I play knight to f5'],
      ['Which one should I. Send.', 'Which one should I.'],
      ['My queen is trapped. Can you send it?', 'My queen is trapped.'],
      ['My queen is trapped. Could you please send that?', 'My queen is trapped.'],
    ]) expect(says(piece), piece).toEqual({ field: '', sent: [message] });
  });

  it('alone, also when it was written down as a word that sounds like it', () => {
    for (const s of ['Send.', 'send', 'Send it!', 'Okay, send.', 'Now send it, please.', 'Sent.', 'Sand.', 'Cent.', 'Scent.', 'Sent it.', 'Sending.', 'Can you send it?']) {
      expect(says('Why did I lose?', s), s).toEqual({ field: '', sent: ['Why did I lose?'] });
    }
  });

  it('is a word like any other when it belongs to what he says', () => {
    for (const s of [
      'Can I send my knight to f5 here?', 'Send my knight to f5.', 'Where should I send it?', 'Where should I send', 'I don\'t want to send', 'Don\'t send it.', 'Please don\'t send.',
      'No wait, do not send it', 'He\'ll send it', 'That is what I would send.', 'I\'d just send it', 'Who did you send?', 'It makes sense.', 'My weekend.', 'I sent my knight to the rim, and it was gone in the end.',
      'It costs a cent.', 'I built it on sand.', 'He sent it.',
    ]) expect(says(s), s).toEqual({ field: s, sent: [] });
  });

  it('short answers are never lost', () => {
    for (const [piece, message] of [['Yes. Send.', 'Yes.'], ['Yes, send.', 'Yes'], ['No. Send it.', 'No.'], ['Okay. Send.', 'Okay'], ['Right, send.', 'Right'], ['Knight. Send.', 'Knight.'], ['e4 send', 'e4']]) {
      expect(says(piece), piece).toEqual({ field: '', sent: [message] });
    }
    expect(says('Is it safe? I think', 'Yes. Send.').sent).toEqual(['Is it safe? I think Yes.']);
  });

  it('with nothing to send, nothing happens', () => {
    for (const s of ['Send.', 'Now send it, please.', '(music) Send.']) expect(says(s), s).toEqual({ field: '', sent: [] });
    // a word that only sounds like it is his answer then, whatever it means
    expect(says('Sent.')).toEqual({ field: 'Sent.', sent: [] });
  });

  it('may be coming: the piece is closed sooner, and nothing else is done', () => {
    expect(maySend('What should I play instead? Send')).toBe(true);
    expect(maySend('Send')).toBe(true);
    // half a second later it is "Can I send my knight to f5?"
    expect(maySend('Can I send?')).toBe(false);
    expect(maySend('What should I play')).toBe(false);
    expect(beforeSend('What should I play', true)).toBeNull();
  });
});

describe('taking words back', () => {
  it('"scratch that" takes the last bit, again and again', () => {
    expect(says('Is my king safe?', 'I think rook to E1 is best.', 'Scratch that.').field).toBe('Is my king safe?');
    expect(says('Is my king safe?', 'I think rook to e1 is best.', 'Scratch that.', 'Show me the best move.', 'Send.').sent).toEqual(['Is my king safe? Show me the best move.']);
    expect(says('Is my king safe?', 'I think so.', 'Delete that.', 'Okay, scratch that please.').field).toBe('');
  });
  it('in the same breath it takes what was just said', () => {
    expect(says('Is my king safe?', 'The rook on e1, no, scratch that.').field).toBe('Is my king safe?');
    expect(says('The rook on e1, scratch that.').field).toBe('');
  });
  it('"start over" takes everything', () => {
    expect(says('Is my king safe?', 'I think so.', 'Start over.').field).toBe('');
    expect(says('Is my king safe?', 'I think so.', 'Okay, clear everything.', 'Hello coach.').field).toBe('Hello coach.');
  });
  it('and in an empty field these are words for the coach', () => {
    for (const s of ['Start over.', 'Scratch that.']) expect(says(s), s).toEqual({ field: s, sent: [] });
  });
  it('when he has typed since, the last sentence goes', () => {
    expect(shown(heard(typed('Is my king safe? I think rook e1.'), 'Scratch that.').box)).toBe('Is my king safe?');
    expect(shown(heard(typed('is my king safe'), 'Scratch that.').box)).toBe('');
  });
});

describe('the field while he talks', () => {
  it('shows the words that are still coming in, and they change until the piece is said', () => {
    let b = heard(EMPTY, 'Why did I lose?').box;
    b = saying(b, 'Was it');
    expect(shown(b)).toBe('Why did I lose? Was it');
    b = saying(b, 'Was it the knight on F');
    b = saying(b, 'Was it the knight on F6');
    expect(shown(b)).toBe('Why did I lose? Was it the knight on f6');
    expect(shown(heard(b, 'Was it the knight on F6?').box)).toBe('Why did I lose? Was it the knight on f6?');
  });
  it('noises are no words, and leave what he has said as it is', () => {
    const b = heard(EMPTY, 'Why did I lose?').box;
    for (const noise of ['', ' ', '.', '(coughs)', '[background noise]', '*music*', '...']) expect(shown(heard(b, noise).box), noise).toBe('Why did I lose?');
  });
  it('he corrects it by typing, and goes on talking', () => {
    const b = heard(typed('Why did I lose this game?'), 'Was it the opening?');
    expect(shown(b.box)).toBe('Why did I lose this game? Was it the opening?');
    expect(heard(b.box, 'Send.').send).toBe('Why did I lose this game? Was it the opening?');
  });
});
