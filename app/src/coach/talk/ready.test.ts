import { describe, expect, it } from 'vitest';
import { NO_KEY, readyFor, type ReadyAnswer, type ReadyId } from './ready';

const ASK: Record<ReadyId, string> = {
  all: 'Explain my evaluation', lose: 'Why do I lose?', work: 'What should I work on?', better: 'Am I getting better?', goal: 'When do I reach my goal?', good: 'What am I good at?',
};
const READY = (Object.keys(ASK) as ReadyId[]).map((id) => ({ id, ask: ASK[id], says: [`answer ${id}`] })) as unknown as ReadyAnswer[];
const idOf = (text: string, alone: boolean) => readyFor(text, READY, alone)?.id ?? null;

describe('the answers that need no AI', () => {
  it('with a key: only for the very words of a question, whatever the commas and capitals', () => {
    for (const id of Object.keys(ASK) as ReadyId[]) expect(idOf(ASK[id], false), id).toBe(id);
    expect(idOf('why do i lose', false)).toBe('lose');
    expect(idOf('Why do I lose so many endgames?', false)).toBeNull();
    expect(idOf('Hello', false)).toBeNull();
  });
  it('without one: the nearest question he can answer', () => {
    const said: [string, ReadyId][] = [
      ['why am I losing so much', 'lose'], ['what are my biggest mistakes', 'lose'], ['what is my weakness', 'lose'],
      ['what should I practise', 'work'], ['how do I get better', 'work'], ['what next?', 'work'],
      ['am I improving', 'better'], ['have I got any better', 'better'], ['is my training working', 'better'],
      ['how long until I reach my target', 'goal'], ['show me the forecast', 'goal'],
      ['what are my strengths', 'good'], ['how am I', 'all'], ['give me an overview', 'all'],
    ];
    for (const [words, id] of said) expect(idOf(words, true), words).toBe(id);
  });
  it('without one, and about something else: none', () => {
    for (const words of ['hello', 'what is the capital of France', 'tell me a joke']) expect(idOf(words, true), words).toBeNull();
    expect(readyFor('why do I lose', [], true)).toBeNull();
  });
});

describe('what he says when he cannot answer', () => {
  it('names the reason and where to change it, and points to the questions only when there are some', () => {
    expect(NO_KEY(true)).toEqual(['That one is too hard for me without a Claude key. You can add one in Settings.', 'Until then, ask me one of the questions below.']);
    expect(NO_KEY(false)).toEqual(["I can't answer that without a Claude key. You can add one in Settings."]);
    expect(NO_KEY(true, true)[0]).toBe('That one is too hard for me while Claude is switched off. You can switch it on in Settings.');
    expect(NO_KEY(false, true)).toEqual(["I can't answer that while Claude is switched off. You can switch it on in Settings."]);
  });
});
