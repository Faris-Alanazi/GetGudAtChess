// The review page keeps its own step counter (0 = the start, 1 = after the first move played). Everything around it
// speaks the game's own half-move number (the saved analysis, the ledger, drills, vision checks, bookmarks, ?ply=
// links, the Moves list, the Game report). These checks read the page's source: every one of those meeting points
// goes through the numbering helper (./numbering.ts), so a game set up at Black's move 30 reads like a normal game.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const VIEW = read('./GameView.tsx');

describe("the review page turns its steps into the game's own move numbers at its edges", () => {
  it('works the numbering out once, from the start position', () => {
    expect(VIEW).toMatch(/numberingOf\(startFen\)/);
  });

  it("reads ?ply= as the game's own move number and writes it back the same way", () => {
    expect(VIEW).toMatch(/num\.stepOf\(Math\.round\(q\)\)/);
    expect(VIEW).toMatch(/next\.set\('ply', String\(num\.gamePly\(v\)\)\)/);
    expect(VIEW).not.toMatch(/next\.set\('ply', String\(v\)\)/);
  });

  it("finds the saved move, its ledger event and its vision check by the game's own ply", () => {
    expect(VIEW).not.toMatch(/recByPly\.get\(ply\)/);
    expect(VIEW).not.toMatch(/recByPly\.get\(viewPly\)/);
    expect(VIEW).not.toMatch(/recByPly\.get\(1\)/);
    expect(VIEW).not.toMatch(/e\.ply === ply\b/);
    expect(VIEW).not.toMatch(/dangerStatus\(visionChecks, game\.id, ply\)/);
  });

  it("gives the Moves list the game's own plies and turns a click back into a step", () => {
    expect(VIEW).not.toMatch(/onSelect=\{setPly\}/);
    expect(VIEW).not.toMatch(/bookMoves\[m\.ply - 1\]/);
    expect(VIEW).toMatch(/onSelect=\{\(p\) => setPly\(num\.stepOf\(p\)\)\}/);
    expect(VIEW).toMatch(/current=\{num\.gamePly\(side \? side\.basePly : ply\)\}/);
  });

  it("gives the Game report the game's own ply and turns its jumps back into steps", () => {
    expect(VIEW).toMatch(/gameReport\(game, analysis, bookMoves, num\)/);
    expect(VIEW).toMatch(/onGo=\{\(p, stay\) => \{ setPly\(num\.stepOf\(p\)\)/);
    expect(VIEW).not.toMatch(/ply=\{ply\}/);
    expect(read('./GameReportCard.tsx')).not.toMatch(/onGo\(1\)/);
  });

  it("saves a bookmark with the game's own ply, and names its move by the game's own number", () => {
    expect(VIEW).not.toMatch(/ply=\{basePly\}/);
    expect(VIEW).not.toMatch(/Math\.ceil\(basePly \/ 2\)/);
    expect(read('../play/PlayPage.tsx')).not.toMatch(/ply: moves\.length \}/);
  });

  it('shows "…" in the White column when the game began with Black\'s move', () => {
    expect(read('../board/MoveStrip.tsx')).toMatch(/blackFirst/);
  });
});
