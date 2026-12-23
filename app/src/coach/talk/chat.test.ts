import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionInfo } from '../api';
import { drawingFor, fromToday, isOver, keepTalk, keptTalk, linesOf, newTalkId, SAID_LINES, sanIn, unheard, type ChatLine } from './chat';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const line = (who: ChatLine['who'], text: string, own?: boolean): ChatLine => ({ id: text, who, text, ...(own ? { own } : {}) });
const NOW = new Date('2026-12-23T10:00:00');
const at = (s: string) => new Date(s).getTime();
const talk = (role: 'owner' | 'coach', when: string, more: Partial<SessionInfo> = {}): Pick<SessionInfo, 'transcript' | 'ended'> =>
  ({ ended: false, transcript: [{ id: 'a', role, text: 'x', at: at(when) }], ...more });

describe('what the server has not heard yet', () => {
  it('goes along with his next question: only what the app answered by itself since the last real answer', () => {
    const lines = [line('you', 'one', true), line('coach', 'two', true), line('you', 'three'), line('coach', 'four'), line('you', 'five', true), line('coach', 'six', true)];
    expect(unheard(lines)).toEqual([{ who: 'you', text: 'five' }, { who: 'coach', text: 'six' }]);
    expect(unheard(lines.slice(0, 4))).toEqual([]);
    expect(unheard([])).toEqual([]);
  });
  it('leaves out what the app noted, and never sends more than a page', () => {
    expect(unheard([line('app', 'Saved.', true), line('you', 'hm', true)])).toEqual([{ who: 'you', text: 'hm' }]);
    const many = Array.from({ length: 60 }, (_, i) => line('coach', `n${i}`, true));
    expect(unheard(many)).toHaveLength(SAID_LINES);
    expect(unheard(many).at(-1)!.text).toBe('n59');
    expect(unheard([line('you', 'y'.repeat(5000), true)])[0].text.length).toBeLessThan(500);
  });
});

describe('a talk from the server', () => {
  it('becomes lines of the page, his own on his side', () => {
    const draw = { arrows: [], squares: [{ square: 'e4', color: 'green' as const }], fens: [START] };
    const got = linesOf({ transcript: [{ id: '1', role: 'owner', text: 'Why?', at: 1, ply: 7, fen: START }, { id: '2', role: 'coach', text: 'Because.', at: 2, draw }, { id: '3', role: 'app', text: 'Right!', at: 3 }] });
    expect(got.map((l) => l.who)).toEqual(['you', 'coach', 'app']);
    expect(got[0]).toMatchObject({ id: '1', text: 'Why?', ply: 7, fen: START });
    expect(got[1].draw).toBe(draw);
    expect(got.some((l) => l.own)).toBe(false);
  });
  it('shows the position again that stood beside his words', () => {
    const position = { type: 'position' as const, fen: START, color: 'white' as const, title: 'Your game of 22 Dec, move 14' };
    const got = linesOf({ transcript: [{ id: '1', role: 'coach', text: position.title, at: 1, position }] });
    expect(got[0]).toMatchObject({ who: 'coach', text: position.title, position });
  });
  it('is from today only when its last word was said today', () => {
    expect(fromToday(talk('coach', '2026-12-23T00:01:00'), NOW)).toBe(true);
    expect(fromToday(talk('coach', '2026-12-22T23:59:00'), NOW)).toBe(false);
    expect(fromToday({ transcript: [] }, NOW)).toBe(false);
  });
  it('is closed the next day, once, and only when he said something in it', () => {
    expect(isOver(talk('owner', '2026-12-22T20:00:00'), NOW)).toBe(true);
    expect(isOver(talk('owner', '2026-12-23T09:00:00'), NOW)).toBe(false);
    expect(isOver(talk('owner', '2026-12-22T20:00:00', { ended: true }), NOW)).toBe(false);
    expect(isOver(talk('coach', '2026-12-22T20:00:00'), NOW)).toBe(false);
    expect(isOver({ ended: false, transcript: [] }, NOW)).toBe(false);
  });
});

describe('the drawings on the board', () => {
  const green = { arrows: [{ from: 'e2', to: 'e4', color: 'green' as const }], squares: [{ square: 'e4', color: 'green' as const }], fens: [START] };
  const red = { arrows: [{ from: 'e2', to: 'e4', color: 'red' as const }, { from: 'd2', to: 'd4', color: 'red' as const }], squares: [], fens: [START, 'other'] };
  it('are the ones of the position that is shown, each arrow once, in the colour named first', () => {
    const d = drawingFor(START, [green, red])!;
    expect(d.arrows).toEqual([green.arrows[0], red.arrows[1]]);
    expect(d.squares).toEqual(green.squares);
    expect(drawingFor('other', [green, red])!.arrows).toHaveLength(2);
    expect(drawingFor('nowhere', [green, red])).toBeNull();
  });
});

describe('small things', () => {
  it('a move in letters, or nothing when it cannot be played', () => {
    expect(sanIn(START, 'g1f3')).toBe('Nf3');
    expect(sanIn(START, 'g1g5')).toBeNull();
    expect(sanIn('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8q')).toBe('a8=Q');
  });
  it('every talk has a name of its own', () => {
    const names = new Set(Array.from({ length: 200 }, newTalkId));
    expect(names.size).toBe(200);
    for (const n of names) expect(n).toMatch(/^s[a-z0-9]{18}$/);
  });
});

describe('where a talk is kept', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('under the name of its place, until it is over', () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) });
    keepTalk('talk', 's1');
    keepTalk('game-7', 's2');
    expect([keptTalk('talk'), keptTalk('game-7'), keptTalk('game-8')]).toEqual(['s1', 's2', null]);
    keepTalk('talk', null);
    expect(keptTalk('talk')).toBeNull();
  });
  it('a browser that keeps nothing does not break the talk', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } });
    expect(() => keepTalk('talk', 's1')).not.toThrow();
    expect(keptTalk('talk')).toBeNull();
  });
});
