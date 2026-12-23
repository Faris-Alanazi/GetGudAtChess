// He talks with the coach while he plays: what his words do to the game, what the coach shows on the board, and what is read
// aloud. The talk itself is the one of the lesson (coach/lesson/useTalk.ts), over the whole game (useGameCoach.ts). The coach
// never moves by himself: a move of his that he names is played when he says yes to it.
import { useState } from 'react';
import type { Color } from '../../contracts/types';
import { LECTURE } from '../../coach/brain/lecture';
import { moveTold, openKind, type LessonEvent, type LessonWords } from '../../coach/brain/lesson';
import type { Facts } from '../../coach/brain/hear/replies';
import type { PageButton } from '../../coach/brain/hear/respond';
import type { LessonMoment } from '../../coach/brain/moments';
import type { Style } from '../../coach/brain/talk';
import type { AskView } from '../../coach/lesson/board';
import { placeOf } from '../../coach/lesson/lessonTalk';
import type { GameCoach } from '../../coach/lesson/useGameCoach';
import { useSpoken } from '../../coach/lesson/useSpoken';
import { useTalk, type LessonTalking } from '../../coach/lesson/useTalk';
import type { PlayContext } from '../../coach/protocol';
import { drawingFor } from '../../coach/talk/chat';
import { LOOKING, THINKING, type TalkLine } from '../../coach/talk/Talk';
import { load, playUci } from '../../core/board';
import type { Look } from '../../why/why';
import type { BoardShape } from '../board/Board';
import { linesOf } from '../lesson/parts';
import { turnOf } from './helpers';

export interface GameTalkSetup {
  coach: GameCoach;
  /** There is something to talk about: a game with the coach that is not over. */
  on: boolean;
  me: Color;
  words: () => LessonWords;
  look: Look;
  setStyle: (s: Style) => void;
  aloud: boolean;
  /** The game's own board. */
  fen: string;
  last?: [string, string];
  play: () => PlayContext;
  facts: Facts;
  /** What he can do now, and does with his words. */
  takeBack: (() => void) | null;
  keep: (() => void) | null;
  resign: () => void;
  move: (uci: string) => void;
}

export interface GameTalk {
  talk: LessonTalking;
  /** What was said, up to the reason of a stop, and what was said after it. */
  lines: TalkLine[];
  since: TalkLine[];
  /** The coach looks something up, or thinks. */
  waiting: string | false;
  /** What the board shows at a stop; null: the game as it stands. */
  view: AskView | null;
  /** What the coach draws on the board that he sees. */
  shapes: BoardShape[];
  showStep: (i: number) => void;
}

const pair = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];
const arrow = (uci: string, brush: BoardShape['brush']): BoardShape => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });

/** The better move of a stop, on the board before his own. */
export const betterView = (m: LessonMoment): AskView => ({
  fen: m.fenBefore, ...(m.prev ? { last: pair(m.prev.uci) } : {}), movable: 'none', shapes: [arrow(m.best.uci, 'green')], highlights: [], tag: 'Before your move',
});
/** "What if I take back?": the board after that move, with the answer as an arrow. */
export function tryView(fen: string, moves: readonly string[], me: Color): AskView | null {
  const c = load(fen);
  if (!c || !moves[0] || !playUci(c, moves[0])) return null;
  const then = c.fen();
  return { fen: then, last: pair(moves[0]), movable: 'none', shapes: moves[1] ? [arrow(moves[1], turnOf(then) === me ? 'green' : 'red')] : [], highlights: [], tag: 'If that is played' };
}

export function useGameTalk(s: GameTalkSetup): GameTalk {
  const { coach, me } = s;
  const { lesson: l, stop } = coach;
  const m = stop?.moment;
  /** What the coach put on the board belongs to this place of the talk, and to this position of the game. */
  const place = `${placeOf(l)}|${s.fen}`;
  const [put, setPut] = useState<{ place: string; view?: AskView; shapes?: BoardShape[] } | null>(null);
  const [told, setTold] = useState<LessonMoment | null>(null);
  const here = put?.place === place && !openKind(l) ? put : null;
  const view = here?.view ?? stop?.view ?? null;
  const seen = view ?? { fen: s.fen, last: s.last };

  const act = (e: LessonEvent) => {
    coach.act(e);
    const now = coach.now.current;
    // the better move is out: it is on the board too
    if (e.type === 'better' && m && moveTold(now)) setPut({ place: `${placeOf(now)}|${s.fen}`, view: betterView(m) });
  };
  function press(b: PageButton) {
    const { talk: say } = s.words();
    if (b === 'takeBack' && s.takeBack) {
      s.takeBack();
      coach.act({ type: 'reply', text: say.itsBack() });
    } else if (b === 'keep') s.keep?.();
    else if (b === 'resign') s.resign();
    else if (b === 'tell' && m?.spot) {
      setTold(m);
      coach.act({ type: 'reply', text: LECTURE[m.spot] });
    }
  }
  /** At a stop a move he names is his answer; else it is played. */
  const answer: GameCoach['answer'] = (uci, by) => (stop ? coach.answer(uci, by) : s.move(uci));

  const said = linesOf(l, 'game', {
    mind: (mind, words) => act({ type: 'mind', mind, words }),
    move: (uci) => { if (l.demo) act({ type: 'again' }); answer(uci); },
    hint: () => act({ type: 'hint' }),
  });
  const upTo = l.told ?? Infinity;
  const lines: TalkLine[] = said.filter((x) => x.id <= upTo);
  const since: TalkLine[] = said.filter((x) => x.id > upTo);
  const part = `stop${said[0]?.id ?? 0}`;
  if (stop && l.joke) lines.push({ key: `${part}:joke`, who: 'coach', text: l.joke });
  const coachLines = [
    ...lines.filter((x) => x.who === 'coach').map(({ key, text }) => ({ key, text })),
    ...(stop?.steps ?? []).map((x, i) => ({ key: `${part}:step${i}`, text: x.text })),
    ...(stop && l.habit ? [{ key: `${part}:habit`, text: l.habit }] : []),
    ...since.filter((x) => x.who === 'coach').map(({ key, text }) => ({ key, text })),
  ];

  const talk = useTalk({
    run: { ...coach, act, answer }, words: s.words, look: s.look, setStyle: s.setStyle,
    about: () => (s.on ? { play: s.play() } : null),
    page: () => ({
      can: { takeBack: !!s.takeBack, keep: !!s.keep, tell: !!m?.spot && l.stage === 'why' && told !== m }, facts: s.facts, fen: seen.fen,
      ...(coachLines.length ? { last: coachLines.at(-1)!.text } : {}),
      sees: { fen: seen.fen, ...(seen.last ? { last: seen.last[1] } : {}) },
    }),
    press,
    // a stop has a board for it; while the game goes on the board stays his, and the coach only draws on it
    show: (fen, moves) => {
      const at = `${placeOf(coach.now.current)}|${s.fen}`;
      const v = stop ? tryView(fen, moves, me) : null;
      if (v) setPut({ place: at, view: v });
      else if (!stop && fen === s.fen) setPut({ place: at, shapes: moves.slice(0, 2).map((uci, k) => arrow(uci, (turnOf(fen) === me) === (k === 0) ? 'green' : 'red')) });
    },
    see: (fens) => {
      if (!m || fens.includes(seen.fen)) return;
      const at = `${placeOf(coach.now.current)}|${s.fen}`;
      const plain = { movable: 'none' as const, shapes: [], highlights: [] };
      if (fens.includes(m.fenAfter)) setPut({ place: at, view: { ...plain, fen: m.fenAfter, last: pair(m.uci), tag: 'After your move' } });
      else if (fens.includes(m.fenBefore)) setPut({ place: at, view: { ...plain, fen: m.fenBefore, ...(m.prev ? { last: pair(m.prev.uci) } : {}), tag: 'Before your move' } });
    },
  });
  useSpoken(talk, s.aloud, coachLines, [placeOf(l), said.filter((x) => x.who === 'you').length].join('|'));

  // while he looks for the answer the coach draws nothing: that would be the answer
  const drawn = openKind(l) ? null : drawingFor(seen.fen, talk.drawing);
  return {
    talk, lines, since, view,
    waiting: l.busy || talk.busy === 'look' ? LOOKING : talk.busy === 'think' ? THINKING : false,
    shapes: [...(here?.shapes ?? []), ...(drawn ? [...drawn.arrows.map((a) => ({ orig: a.from, dest: a.to, brush: a.color })), ...drawn.squares.map((q) => ({ orig: q.square, brush: q.color }))] : [])],
    showStep: (i) => { setPut(null); stop?.showStep(i); },
  };
}
