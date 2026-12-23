// The small board of a moment (Progress) draws its arrows at once. They once waited for the next screen refresh, and a
// page in the background never gets one, so the boards stood there without them.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MomentBoard } from './parts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const html = (p: { wrong?: string; right?: string }) => renderToStaticMarkup(createElement(MomentBoard, { fen: START, ...p }));
const arrows = (p: { wrong?: string; right?: string }) => (html(p).match(/class="cc-arrow"/g) ?? []).length;

describe('the small board of a moment', () => {
  it('shows the wrong move and the right one from its first drawing', () => {
    expect(arrows({ wrong: 'g2g4', right: 'e2e4' })).toBe(2);
  });
  it('shows one arrow when there is one move to show, or when both are the same', () => {
    expect(arrows({ right: 'e2e4' })).toBe(1);
    expect(arrows({ wrong: 'e2e4', right: 'e2e4' })).toBe(1);
    expect(arrows({})).toBe(0);
  });
  it('has no letters or square names: it is a picture', () => {
    expect(html({ right: 'e2e4' })).toContain('cc-coords-off');
  });
});
