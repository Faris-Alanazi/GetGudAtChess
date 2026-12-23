// The panel "Before every move": how a row looks, and that every screen with a board to think on shows it.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRAMEWORK } from '../../framework/lines';
import { rowLook, safeLineOn, shieldOn, wordOn } from './look';

const UI = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(UI, rel), 'utf8');

describe('how a row of the panel looks', () => {
  it('is plain when nothing points at it', () => {
    expect(rowLook('chance', {})).toBe('plain');
    expect(rowLook('chance', { lit: { line: 'better', words: [] } })).toBe('plain');
  });

  it('the question that finds the move is lit', () => {
    expect(rowLook('chance', { lit: { line: 'chance', words: ['Take'] } })).toBe('found');
  });

  it('a stop in a game lights its question as a warning', () => {
    expect(rowLook('threat', { lit: { line: 'threat', words: [] }, tone: 'stop' })).toBe('stop');
  });

  it('a reminder lights its own row only, and only while it is on', () => {
    expect(rowLook('threat', { cue: 'threat', cueOn: true })).toBe('cue');
    expect(rowLook('threat', { cue: 'threat', cueOn: false })).toBe('plain');
    expect(rowLook('chance', { cue: 'threat', cueOn: true })).toBe('plain');
  });

  it('the lit question wins over a reminder', () => {
    expect(rowLook('threat', { lit: { line: 'threat', words: [] }, cue: 'threat', cueOn: true })).toBe('found');
  });

  it('only the words the move shows are marked, and only on the lit row', () => {
    const lit = { line: 'chance' as const, words: ['Take', 'Check'] };
    expect(wordOn('chance', 'Take', lit)).toBe(true);
    expect(wordOn('chance', 'Attack', lit)).toBe(false);
    expect(wordOn('better', 'Take', lit)).toBe(false);
    expect(wordOn('chance', 'Take', null)).toBe(false);
  });
});

describe('the shield at the end of every row: Safe?, part of every step', () => {
  const ids = FRAMEWORK.map((l) => l.id);

  it('is marked on no row while the move was safe', () => {
    expect(ids.filter((id) => shieldOn(id, {}))).toEqual([]);
    expect(ids.filter((id) => shieldOn(id, { lit: { line: 'chance', words: ['Take'] } }))).toEqual([]);
  });

  it('a move that was not safe, once answered: the shield of the better move\'s row', () => {
    expect(ids.filter((id) => shieldOn(id, { lit: { line: 'better', words: [], safe: true } }))).toEqual(['better']);
  });

  it('a hint or a stop about a move that was not safe: the shield of every row, and no row lit', () => {
    const state = { shields: true, tone: 'stop' as const };
    expect(ids.filter((id) => shieldOn(id, state))).toEqual(ids);
    expect(ids.map((id) => rowLook(id, state))).toEqual(['plain', 'plain', 'plain']);
  });

  it('the Safe? sentence shows under the lit row only, never under a passing reminder', () => {
    expect(ids.filter((id) => safeLineOn(id, { lit: { line: 'chance', words: [] } }))).toEqual(['chance']);
    expect(ids.filter((id) => safeLineOn(id, { lit: { line: 'threat', words: [] }, tone: 'stop' }))).toEqual(['threat']);
    expect(ids.filter((id) => safeLineOn(id, { cue: 'threat', cueOn: true }))).toEqual([]);
    expect(ids.filter((id) => safeLineOn(id, { shields: true }))).toEqual([]);
  });
});

describe('one framework on every screen with a board to think on', () => {
  const SCREENS = ['puzzles/ItemBoard.tsx', 'play/PlayPage.tsx'];

  it('sits beside the board on a wide screen and under it on a phone', () => {
    for (const f of SCREENS) {
      const src = read(f);
      expect(src.includes('<FrameworkSide'), `${f} shows the panel beside the board`).toBe(true);
      expect(src.includes('<FrameworkUnder'), `${f} shows the strip under the board`).toBe(true);
    }
  });

  it('the older three-question box is gone: there is one list, not two', () => {
    expect(existsSync(join(UI, 'play', 'Questions.tsx'))).toBe(false);
    for (const f of SCREENS) expect(read(f).includes("'./Questions'"), f).toBe(false);
  });

  it('never counts the questions in its words, so the list can change without the screens lying', () => {
    const src = read('framework/Framework.tsx');
    expect(/\b(three|four|3|4) questions\b/i.test(src)).toBe(false);
  });

  it('a small shield in every row says the one Safe? sentence: no fourth row, three boxes on a phone', () => {
    const src = read('framework/Framework.tsx');
    for (const word of ['ShieldCheck', 'SAFE_QUESTION', 'SAFE_WHY', 'grid-cols-3']) expect(src, word).toContain(word);
    expect(src).not.toContain('grid-cols-4');
  });

  it('the shield tag on a move that was not safe says the same sentence', () => {
    const src = read('framework/ShieldTag.tsx');
    for (const word of ['ShieldAlert', 'SAFE_QUESTION', 'SAFE_WHY']) expect(src, word).toContain(word);
  });

  it('the three questions window says once why Safe? sits under Threat?, and the Train page and the side menu open it', () => {
    expect(read('framework/QuestionsModal.tsx')).toContain('SAFE_WHY');
    expect(read('train/TrainHub.tsx')).toContain('<QuestionsModal');
    expect(read('../App.tsx')).toContain('<QuestionsModal');
  });

  it('a weak spot or a lesson from a move that was not safe carries the shield tag', () => {
    expect(read('framework/SpotQuestion.tsx')).toContain('{SPOTS[spot].shield && <ShieldTag');
    for (const f of ['games/GameReportCard.tsx', 'evaluation/PartsOfMyGame.tsx']) expect(read(f), f).toContain('<SpotQuestion spot=');
  });

  it('a puzzle from the player\'s own game lights its question from its precise weak spot too', () => {
    expect(read('puzzles/shown.ts')).toMatch(/cause: puzzle\.cause, spot: puzzle\.spot/);
  });

  it('a stop in a game about a move that was not safe marks every shield; with the list hidden the coach says the question', () => {
    const src = read('play/PlayPage.tsx');
    expect(src).toMatch(/shields: stopUnsafe/);
    expect(src).toMatch(/const stopUnsafe = isUnsafeCheck\(stopQuestion\)/);
    expect(read('play/CoachBeside.tsx')).toMatch(/!listShown && <Question q=\{questionOf\(m\)\}/);
  });

  it('a game with the coach counts its stops under the questions of the list, with the shield tag', () => {
    const src = read('play/CoachBeside.tsx');
    expect(src).toContain('s.byLine.map');
    expect(src).toContain('<ShieldTag');
    // the saved kinds (my_move_safe...) are no rows of their own any more
    expect(src).not.toMatch(/byQuestion|CHECK_NAMES/);
  });

  it('the game review shows the same three questions as rows that explain the move (no second list of its own)', () => {
    // the rows replace the "Before every move" card there; they take the names and colours of
    // framework/lines.ts and are filled from the "Why?" facts
    const src = read('games/GameView.tsx');
    expect(src).not.toMatch(/FrameworkSide|FrameworkUnder/);
    expect(src).toContain('<QuestionRows');
    expect(read('games/review/parts.tsx')).toMatch(/FRAMEWORK\.find\(\(x\) => x\.id === r\.q\)/);
  });

  it('the hint is never blue: blue is the colour of Chance?', () => {
    // the hint is a green square on the piece that moves, and a line in the words of the panel
    expect(read('puzzles/shown.ts')).toMatch(/square: hint, color: 'green' as const/);
    for (const f of ['puzzles/panel.tsx', 'puzzles/ItemBoard.tsx']) expect(read(f), f).not.toMatch(/border-info\/40|bg-info\/10|text-info/);
  });
});
