// The review page's right panel: the move on the board at the top, the three questions and the engine lines under it, the
// moves right below them down to the step buttons, and a Coach section at the bottom, closed until he opens it.
// No empty hole between the engine lines and the moves.
// These checks read the source, like the other wiring tests of this page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const VIEW = read('../GameView.tsx');
const LIST = read('../../frame/MovesPart.tsx');
// the panel and the coach's part are shared with the other board pages (ui/frame)
const PANEL = read('../../frame/SidePanel.tsx');
const COACH = read('../../frame/CoachSection.tsx');

describe('the review panel layout', () => {
  it('lists the moves right under what the panel says, and gives them the room that is left', () => {
    expect(VIEW).toMatch(/moves=\{\(\s*<MovesPart/);
    // as tall as the board, whatever it says: the step buttons stand still while he goes through the game
    expect(VIEW).toMatch(/<SidePanel\s+tall\n/);
    expect(LIST).toMatch(/group-data-\[tall\]\/side:grow/);
    // where there is little room the list gives way first, but three rows of it stay
    expect(LIST).toMatch(/LEAST_ROWS = 3/);
    expect(LIST).toMatch(/flexShrink: 1000/);
  });

  it('puts the questions and the engine lines above the moves; only where there is no list do they take all the room', () => {
    expect(PANEL).toMatch(/className=\{cx\('-mb-px min-h-0 overflow-y-auto', tall && !moves && 'flex-1'\)\} data-side-body>\{children\}/);
    expect(PANEL.indexOf('{moves}')).toBeGreaterThan(PANEL.indexOf('data-side-body'));
    // they are the panel's children: what comes after the panel's own settings and before its end
    const body = VIEW.slice(VIEW.indexOf('</CoachSection>'), VIEW.indexOf('</SidePanel>'));
    for (const part of ['<GameReportCard', '<QuestionRows', '<EngineBox', '<WorldMoves']) expect(body, part).toContain(part);
    // the move on the board stays in view above them
    expect(VIEW).toMatch(/under=\{above && \(\s*<>\s*\{moveSection\}/);
  });

  it('has "Ask the coach" at the bottom, closed by default, with the one talk of every page', () => {
    expect(VIEW).toMatch(/foot=\{\(\s*<CoachSection open=\{coachOpen\}/);
    // opened only by the player (or a ?coach= link he followed): nothing starts by itself
    expect(VIEW).toMatch(/\[coachOpen, setCoachOpen\] = useState\(\(\) => params\.has\('coach'\)\)/);
    expect(VIEW).not.toMatch(/coach\.current\?\.(ask|say)/);
    // the talk is only mounted while the section is open, so a closed section asks the server nothing
    expect(COACH).toMatch(/\{open && <div data-coach-body[^>]*>\{children\}<\/div>\}/);
    expect(VIEW.match(/<BoardTalk\s/g)?.length).toBe(1);
    // no more coach laid over the whole panel
    expect(VIEW).not.toMatch(/absolute inset-0 z-20/);
    // the Coach section comes after the step buttons: the last thing in the panel
    expect(PANEL.lastIndexOf('{foot}')).toBeGreaterThan(PANEL.lastIndexOf('data-controls'));
  });
});
