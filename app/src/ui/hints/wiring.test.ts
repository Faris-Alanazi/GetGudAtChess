import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Where the hints are wired into the pages. The pages are React screens and the tests run without a browser, so
// these checks read the pages' source (as pen.test.ts and stamps.test.ts do): every board that may show the hints
// draws them and has the two buttons, and the hints stay hidden where they would give an answer away (a question of
// the coach, "Show me why") or while a game is still being played.
const src = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(src, rel), 'utf8');

/** The text of the first call `name(...)` after `from`, brackets balanced; '' when there is none. */
function callOf(text: string, name: string, from = 0): string {
  const at = text.indexOf(`${name}(`, from);
  if (at < 0) return '';
  let depth = 0;
  for (let i = at + name.length; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(at, i + 1);
  }
  return '';
}

/** The opening tag of the first JSX element `<Name ...>` after `from` (not `<NameMore`); '' when there is none. */
function tagOf(text: string, name: string, from = 0): string {
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g');
  re.lastIndex = from;
  const m = re.exec(text);
  if (!m) return '';
  let depth = 0;
  for (let i = m.index + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return text.slice(m.index, i + 1);
  }
  return '';
}

/** The JSX given to `const name = (...)`. */
const blockOf = (text: string, name: string) => callOf(text, '', text.indexOf(`const ${name} = (`) + `const ${name} = `.length);

describe('the helpers of this check', () => {
  it('find a call, a tag and a block, brackets and arrows inside included', () => {
    const t = 'const a = f(1, g(2)); <BoardTools /><Board fen={x} onMove={() => go(1)} shapes={s} />; const tools = (<><X /></>);';
    expect(callOf(t, 'f')).toBe('f(1, g(2))');
    expect(callOf(t, 'nothing')).toBe('');
    expect(tagOf(t, 'Board')).toBe('<Board fen={x} onMove={() => go(1)} shapes={s} />');
    expect(tagOf(t, 'Nothing')).toBe('');
    expect(blockOf(t, 'tools')).toBe('(<><X /></>)');
  });
});

describe('the game page (/games/:id, also the coach\'s review board)', () => {
  const t = read('ui/games/GameView.tsx');

  // the three question rows (one colour on the board at a time), and the analysis board's tools too (Engine, Best, Threat,
  // Why?): an arrow is faster to read than a line of text. B and T are off until he turns them on, and they wait while a
  // row is pressed, so a pressed row still has the board to itself.
  it('has the analysis board\'s tools on its rail, in the same order: Engine, B and T, Why?', () => {
    const rail = blockOf(t, 'rail');
    expect(rail).toMatch(/name="Engine"/);
    expect(rail).toMatch(/<HintToggles size="sm" rail waiting=\{hints\.waiting\} problem=\{hints\.problem\} \/>/);
    expect(rail).toMatch(/name="Why\?"/);
    expect(rail.indexOf('name="Engine"')).toBeLessThan(rail.indexOf('<HintToggles'));
    expect(rail.indexOf('<HintToggles')).toBeLessThan(rail.indexOf('name="Why?"'));
    expect(t).toMatch(/useHintKeys\(\)/);
  });

  it('draws B and T for the position on the board; they wait while a row is pressed or the coach asks', () => {
    const call = callOf(t, 'useHintArrows');
    expect(call).toMatch(/enabled:[^}]*!rowPressed/);
    expect(call).toMatch(/enabled:[^}]*!coachQuestion/);
    // the position on the board, as on the analysis board and in the engine box's top line: one meaning for the green
    // arrow (a pressed Better? row shows its own board, the one before the move, with its own green arrow)
    expect(call).not.toMatch(/game:/);
    expect(t).toMatch(/const rowPressed = whyOn && !side && !!shownMove && !isBook && !!lit && !coachQuestion;/);
    expect(tagOf(t, 'Board')).toMatch(/shapes=\{withHints\(shapes, hints\.shapes\)\}/);
    // worked out before the page's early return, so the hooks keep their order
    expect(t.indexOf('useHintArrows(')).toBeGreaterThan(0);
    expect(t.indexOf('useHintArrows(')).toBeLessThan(t.indexOf('if (!parsed)'));
  });

  it('lets B use the lines the page already has: the saved analysis first, else its own engine', () => {
    expect(t).toMatch(/if \(savedLines\?\.length\) hintEngine\.prime\(fen, savedLines\);/);
    expect(t).toMatch(/if \(lines\?\.length\) hintEngine\.prime\(fen, lines\);\s*\/\/ eslint-disable-next-line react-hooks\/exhaustive-deps\s*\}, \[live\.update\]\);/);
  });

  it('opens with the engine and the three questions on; Engine off stops the live engine and hides its lines', () => {
    expect(t).toMatch(/const \[engineOn, setEngineOn\] = useState\(true\);/);
    expect(t).toMatch(/const \[whyOn, setWhyOn\] = useState\(true\);/);
    expect(callOf(t, 'useLiveLines')).toMatch(/!useSaved && engineOn \? fen : null/);
    expect(callOf(t, 'useLiveLines')).toMatch(/on: !!parsed && !useSaved && engineOn/);
    expect(t).toMatch(/\{engineOn && \(\s*<div className=\{PANEL_PART\}>\s*<EngineBox /);
  });

  it('Why? off hides the rows and asks the engine nothing for them', () => {
    expect(t).toMatch(/const whyInput: WhyInput \| null = whyOn && shownMove && !isBook && !coachQuestion/);
    expect(t).toMatch(/!side && ply > 0 && \(isBook \|\| whyOn\) \?/);
  });

  it('builds the rows from the "Why?" facts, worked out on landing on a move with the saved analysis first', () => {
    expect(t).toMatch(/useWhy\(/);
    expect(t).toMatch(/\{ auto: true \}/);
    // the saved lines of the position the card looks at: before his move, or after theirs the one he faces
    expect(t).toMatch(/whyRec\?\.lines\?\.length \? \[\{ fen: whyRec\.fenBefore, lines: whyRec\.lines/);
    expect(t).toMatch(/theirTurnCard \? \(ply < n \? recByPly\.get\(num\.gamePly\(ply \+ 1\)\) : undefined\) : rec/);
    expect(t).toMatch(/questionRows\(whyState\.why, whyInput/);
  });

  it('hides whatever would give the answer away while a question of the coach is open: the rows, the engine, the line, the score', () => {
    expect(t).toMatch(/\) : coachQuestion \? \(\s*<HiddenWhileAsked \/>\s*\) : !side && ply > 0/);
    expect(t).toMatch(/\{!reportShown && !coachQuestion && \(\s*<>\s*\{engineOn/);
    expect(t).toMatch(/\{lineToPlay && !coachQuestion && \(/);
    expect(tagOf(t, 'EvalBar')).toMatch(/off=\{coachQuestion \|\| /);
    expect(tagOf(t, 'BoardTalk')).toMatch(/onQuestion=\{setCoachQuestion\}/);
  });

  it('has no "Best next move" switch any more (two green arrows that meant different things)', () => {
    expect(t).not.toMatch(/Best next move/);
    expect(t).not.toMatch(/showBest/);
    expect(t).not.toMatch(/nextRec/);
  });

  it('explains Brilliant, Great, Miss and a drawn ending with the words of core/marks.ts (on the mark)', () => {
    expect(t).toMatch(/markReason\(rec, special\)/);
    expect(t).not.toMatch(/specialReason/);
    expect(t).toMatch(/rec\.label === 'miss' \|\| rec\.drawnEnd \? markReason\(rec\)/);
  });
});

describe('the free board (/board)', () => {
  const t = read('ui/boardlab/BoardLabPage.tsx');

  it('shows the hints only while it is a board to play on (not while a position is set up)', () => {
    const call = callOf(t, 'useHintArrows');
    expect(call).toMatch(/enabled:[^}]*mode === 'play'/);
    expect(t).toMatch(/useHintKeys\(mode === 'play'\)/);
    expect(blockOf(t, 'boardTools')).toMatch(/mode === 'play' && <HintToggles size="sm"/);
  });

  it('hides them, the engine and the score while a question of the coach is open', () => {
    expect(callOf(t, 'useHintArrows')).toMatch(/enabled:[^}]*coachQuestion/);
    expect(t).toMatch(/\{coachQuestion \? <HiddenWhileAsked \/> : \(\s*<>\s*\{whyState\.open/);
    expect(tagOf(t, 'EvalBar')).toMatch(/off=\{!engineLive \|\| coachQuestion\}/);
    expect(tagOf(t, 'BoardTalk')).toMatch(/onQuestion=\{setCoachQuestion\}/);
  });

  it('draws them on its board and lets them use what its own engine finds', () => {
    expect(tagOf(t, 'Board')).toMatch(/shapes=\{(?:why[A-Za-z]* \? whyState\.shapes : )?withHints\(/);
    expect(t).toMatch(/hintEngine\.prime\(fen, lines\)/);
  });
});

describe('the play page (/play)', () => {
  const t = read('ui/play/PlayPage.tsx');
  const game = t.indexOf('function PlayGame(');

  it('shows the hints only once the game is over, never while it is played', () => {
    const call = callOf(t, 'useHintArrows', game);
    expect(call).toMatch(/enabled:\s*!!ending\b/);
    expect(t).toMatch(/useHintKeys\(!!ending\)/);
    expect(blockOf(t, 'boardTools')).toMatch(/\{ending && <HintToggles size="sm"/);
  });

  it('works them out before it draws the board frame (full screen is the same frame, no early return)', () => {
    const at = t.indexOf('useHintArrows(', game);
    expect(at).toBeGreaterThan(game);
    expect(at).toBeLessThan(t.indexOf('<BoardFrame', game));
    expect(t.indexOf('if (focusOn)', game)).toBe(-1);
  });

  it('draws them on the game\'s board (not on the board of the setup screen)', () => {
    // the first board of the game is the coach's stop, with his arrows only: the hints are of a finished game
    const stop = tagOf(t, 'Board', game);
    expect(stop).toContain('{...atStop}');
    expect(stop).not.toMatch(/[hH]ints/);
    expect(tagOf(t, 'Board', t.indexOf(stop, game) + stop.length)).toMatch(/shapes=\{(?:why[A-Za-z]* \? whyState\.shapes : )?withHints\(boardShapes, boardHints\.shapes\)\}/);
    expect(tagOf(t, 'Board')).not.toMatch(/[hH]ints/);
  });

  it('has no question of the coach open then: he asks only while the game is played', () => {
    expect(t).toMatch(/const status = ending \? null :/);
    expect(t.match(/<CoachStop\b/g)).toHaveLength(1);
    expect(t.indexOf('<CoachStop')).toBeGreaterThan(t.indexOf('const status = ending'));
  });
});

describe('the talk with the coach tells the page when one of his questions is open', () => {
  const t = read('coach/talk/useCoachChat.ts');

  it('says so when a question opens or closes, and once more when the talk is closed', () => {
    expect(t).toMatch(/onQuestion\?: \(open: boolean\) => void;/);
    expect(t).toMatch(/const open = !!question;\s*useEffect\(\(\) => \{ live\.current\.onQuestion\?\.\(open\); \}, \[open\]\);/);
    expect(t).toMatch(/useEffect\(\(\) => \(\) => live\.current\.onQuestion\?\.\(false\), \[\]\);/);
  });
});

describe('the board', () => {
  it('gives every arrow its own key, also when the page and the player draw the same arrow', () => {
    const t = read('ui/board/Board.tsx');
    expect(t).toMatch(/arrows\.map\(\(a, i\) =>/);
    expect(t).toMatch(/key=\{`\$\{i\}/);
  });
});
