import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { groupLines } from '../../course/groups';
import { OPENINGS, openingById } from '../../course/lines';
import { asksOf, expandLine, pliesOf } from '../../course/trainer';
import { trapAsks, trapFrom } from '../../course/trap';
import { pathOf, treeOf } from '../../course/tree';
import type { CourseTrap, OpeningDef } from '../../course/types';
import { COURSE_BRUSH, POINT_BRUSH, brushOf } from './colours';
import type { Ctx, Tab } from './ctx';
import { Learn } from './Learn';
import { moveText } from './parts';
import { Practice } from './Practice';
import { Traps } from './Traps';

// Practice asks him to play from memory, so nothing gives a move away before he has found it: no engine, no arrows, no
// ideas, no move of his in the text of the page. The study board locks its own tools (ui/study/guard.test.ts).
const read = (file: string) => readFileSync(path.join(__dirname, file), 'utf8');

/** The engine, in a source text: its folder, its live lines, its boxes, the review's panel pieces (EngineBox). */
const usesEngine = (text: string) =>
  /from\s+['"][^'"]*\/engine\/|useLiveLines|EngineBox|EngineLines|games\/review\//.test(text);

/** A course file and the course files it imports ('./frame' is frame.tsx), and theirs. */
function builtFrom(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [...seen];
  seen.add(file);
  for (const m of read(file).matchAll(/from\s+'\.\/([\w-]+)'/g)) {
    const next = [`${m[1]}.tsx`, `${m[1]}.ts`].find((f) => existsSync(path.join(__dirname, f)));
    if (next) builtFrom(next, seen);
  }
  return [...seen];
}

const nothing = () => {};
/** An opening's page as Practice sees it, with nothing practised yet. */
function ctxOf(opening: OpeningDef, tab: Tab, lineId = opening.lines[0].id, mixed = false): Ctx {
  const tree = treeOf(opening);
  const kids: Ctx['order'] = (n) => n.children;
  return {
    opening, tree, tabs: ['plan', 'learn', 'traps', 'practice'], tab, setTab: nothing, mixed, stats: new Map(), order: kids, ids: tree.lineIds,
    groups: groupLines(tree), names: null, book: null, progress: {}, lineId, setLineId: nothing,
    walk: { sans: pathOf(tree.leafOf.get(lineId)!), at: 0 }, setWalk: nothing, openLine: nothing, practise: nothing,
  };
}
/** The page as it opens, as text. */
const pageOf = (what: typeof Practice, ctx: Ctx) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(what, { ctx })));
/** The move with its number ("3...c5") or its idea stands in the page. */
const tells = (html: string, p: { ply: number; san: string; idea: string }) =>
  html.includes(moveText(p.ply, p.san).replace(/&/g, '&amp;')) || (p.idea.length > 8 && html.includes(p.idea.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')));

describe('Practice gives nothing away', () => {
  it.each(OPENINGS.map((o) => [o.id, o] as [string, OpeningDef]))('%s: no line shows a move of his before he has found it', (_, o) => {
    for (const l of o.lines) {
      const plies = pliesOf(l);
      const html = pageOf(Practice, ctxOf(o, 'practice', l.id));
      expect(html).toContain('Your move');
      for (const i of asksOf(plies, o.reached.length)) expect(tells(html, plies[i]), `${l.id}: ${moveText(i + 1, plies[i].san)}`).toBe(false);
    }
  });

  it('the check sees his moves where they do show: in Learn', () => {
    const o = openingById('caro-kann')!;
    const ctx = ctxOf(o, 'learn', 'caro-adv-nf3');
    const plies = pliesOf(o.lines.find((l) => l.id === 'caro-adv-nf3')!);
    const html = pageOf(Learn, { ...ctx, walk: { ...ctx.walk, at: 5 } }); // after 3.e5: his 3...c5 comes next
    expect(tells(html, plies[5])).toBe(true);
    expect(html).toContain(plies[4].idea);
  });

  it('Mixed does not say which line it is', () => {
    const o = openingById('ponziani')!;
    const html = pageOf(Practice, ctxOf(o, 'practice', undefined, true));
    expect(html).toMatch(/Line 1 of \d/);
    expect(html).not.toContain('data-lines');
    for (const l of o.lines) for (const p of pliesOf(l).slice(o.reached.length)) expect(tells(html, p), `${l.id}: ${p.san}`).toBe(false);
  });

  it('a trap says nothing of the move to find, nor what went wrong', () => {
    const caro = openingById('caro-kann')!;
    const t = (whose: CourseTrap['whose'], moves: string, mistake: number): CourseTrap => ({
      id: whose, title: 'A made-up trap', whose, text: 'Only told at the end.', mistake,
      moves: moves.split(' ').map((san, i) => ({ san, idea: `The idea of move ${i + 1} is told later.` })),
    });
    for (const trap of [t('theirs', 'e4 c6 d4 d5 e5 c5 dxc5 e6 b4 a5', 8), t('yours', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 f4 e6 Nf3 Bxc5', 9)]) {
      const o: OpeningDef = { ...caro, traps: [trap] };
      const plies = expandLine(trap.moves, 'black');
      // his own trap is shown to him once, so look at it as he plays it: he has met it before
      const ctx = { ...ctxOf(o, 'traps'), progress: { [`trap-${trap.id}`]: { id: `trap-${trap.id}`, attempts: 1, cleanRuns: 0, slips: 1 } } };
      const html = pageOf(Traps, ctx);
      expect(html).toContain('A made-up trap');
      expect(html).not.toContain('Only told at the end.');
      for (const i of trapAsks(trap, plies, trapFrom(trap, o))) expect(tells(html, plies[i]), `${trap.whose}: ${plies[i].san}`).toBe(false);
    }
  });

  it('while he plays, the only arrow is the move he has just missed, in the course\'s colour', () => {
    const text = read('memory.tsx');
    expect(text).toContain('open: over');
    expect(text).toContain('shapes: run.missed ? [arrowOf(turn.uci, COURSE_BRUSH)] : []');
    expect(text).not.toMatch(/POINT_BRUSH|'green'/);
  });

  it('no file of the openings runs an engine of its own: the study board has the one engine, and locks it', () => {
    expect(usesEngine("import { useLiveLines } from '../../engine/useLiveLines';")).toBe(true);
    expect(usesEngine("import { EngineBox } from '../games/review/parts';")).toBe(true);
    const files = builtFrom('OpeningPage.tsx');
    expect(files).toEqual(expect.arrayContaining(['Practice.tsx', 'Mixed.tsx', 'Traps.tsx', 'Learn.tsx', 'memory.tsx', 'frame.tsx']));
    expect(files.filter((f) => usesEngine(read(f)))).toEqual([]);
  });
});

describe('one colour, one meaning', () => {
  it('blue is the course, gold the reply pointed at; green stays the engine\'s', () => {
    expect(POINT_BRUSH).toBe('yellow');
    expect(COURSE_BRUSH).toBe('blue');
    expect(brushOf('green')).toBe('blue');
    expect(brushOf('blue')).toBe('blue');
    expect(brushOf('red')).toBe('red');
    for (const tone of ['green', 'blue', 'red', 'orange', 'yellow'] as const) expect(brushOf(tone)).not.toBe('green');
  });
});
