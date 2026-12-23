// "Go through it with the coach": a lesson about one game, on the board of the review (/games/<id>?coach=lesson). The coach
// asks before it tells: what did you have in mind, show me, find it yourself; then the reason, step by step on the board.
// It needs no key: every sentence comes from rules and from the engine on this computer (coach/brain). He answers with a
// button, on the board, or in his own words, typed or spoken (coach/lesson/useTalk.ts); with a key the coach's AI hears what
// the rules don't understand. While he looks for the answer every tool is locked; once it is out the board is the full
// study board (ui/study).
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, CopyPlus, Eye, FlaskConical, Lightbulb, RotateCcw, Target } from 'lucide-react';
import type { Color, GameAnalysis, GameRecord } from '../../contracts/types';
import { LECTURE } from '../../coach/brain/lecture';
import { factsOf } from '../../coach/brain/hear/replies';
import type { PageButton } from '../../coach/brain/hear/respond';
import { fearBoard, planBoard, writeMove } from '../../coach/brain/judge';
import { ending, justSaid, momentNow, questionOf, testNow, triesUsed, type Stage } from '../../coach/brain/lesson';
import { momentId } from '../../coach/brain/moments';
import { habitWords, lessonsSoFar } from '../../coach/brain/next';
import { useLessons } from '../../coach/brain/store';
import { MINDS, STYLES } from '../../coach/brain/talk';
import { TEST_ANSWERS } from '../../coach/brain/whatIf';
import { arrowMove, arrowOwner, askView, stepAt, stepShapes } from '../../coach/lesson/board';
import { placeOf } from '../../coach/lesson/lessonTalk';
import { useLesson } from '../../coach/lesson/useLesson';
import { useSpoken } from '../../coach/lesson/useSpoken';
import { useTalk } from '../../coach/lesson/useTalk';
import { drawingFor } from '../../coach/talk/chat';
import { LOOKING, Newest, Talk, THINKING, type TalkLine } from '../../coach/talk/Talk';
import { TalkBox } from '../../coach/talk/TalkBox';
import { SPOTS } from '../../eval/spots';
import { useApp } from '../../store/useApp';
import { Board, type BoardShape } from '../board/Board';
import { badgeFor, squareColorFor } from '../board/labels';
import { BoardFrame } from '../frame/BoardFrame';
import { PlayerBar } from '../frame/PlayerBar';
import { PANEL_BAR, PANEL_GOLD, PANEL_SMALL, SidePanel } from '../frame/SidePanel';
import { materialOf } from '../frame/material';
import { Segmented, Toggle, cx } from '../kit';
import { puzzlesLink } from '../puzzles/address';
import { useSessionKeys } from '../kit/keys';
import { StudyEvalBar, StudyLines, StudyMoves, StudyRail, studyBar, useStudy } from '../study';
import { DayLine, DayNext, isDayLink, useTrainClock } from '../train/day';
import { Dots, linesOf, MindAnswers, MomentList, NotThat, Question, WhySteps } from './parts';
import { TalkMenu } from './TalkMenu';

/** What he looks at once the reason is out. A new moment, or coming back to one, starts it again. */
interface Sight {
  key: string;
  /** The step of the reason on the board, and how many he has seen. */
  step: number;
  seen: number;
  /** The line under the board: his own move and what follows with best play, or the better move and what follows. */
  line: 'played' | 'better';
  /** "Tell me more" was pressed. */
  told: boolean;
}

/** What the empty box invites him to. */
const BOX: Record<Stage, string> = {
  hello: 'Say something, or press Start', mind: 'Or say it in your own words', show: 'Or say the move', find: 'Say the move, or ask me something',
  test: 'Or just say it', why: 'Ask me anything about this', end: 'Ask me anything about this game',
};

export default function LessonView({ game, analysis }: { game: GameRecord; analysis: GameAnalysis }) {
  const running = useLesson(game, analysis);
  const { lesson, style, setStyle, act, answer, showMe, more, tests, good } = running;
  const { stage } = lesson;
  const m = momentNow(lesson);
  const run = lesson.runs[lesson.i];
  // "Test me": a changed position; once he has answered (`told`) the study board opens on it
  const test = testNow(lesson);
  const told = !!test && lesson.test?.said !== undefined;
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const settings = useApp((s) => s.settings);
  const saveSettings = useApp((s) => s.saveSettings);
  const records = useLessons((s) => s.lessons);
  const kept = useLessons((s) => s.error);
  // a lesson counts for today's 30 minutes; begun from there, it leads on to the next part
  useTrainClock('coach');
  const ofDay = isDayLink(useLocation().search);
  const navigate = useNavigate();

  // ----- what he looks at once the reason is out -----
  const steps = m?.why.steps ?? [];
  const key = stage === 'why' ? `why ${lesson.i}` : stage;
  const [state, setState] = useState<Sight>({ key: '', step: 0, seen: 1, line: 'played', told: false });
  let sight = state;
  if (state.key !== key) {
    // seen before: everything is there at once
    sight = { key, step: 0, seen: lesson.says.length ? 1 : steps.length, line: 'played', told: false };
    setState(sight);
  }
  const look = (change: Partial<Sight>) => setState({ ...sight, ...change });
  const step = steps[sight.step];
  const onPlayed = stage === 'why' && sight.line === 'played';

  // ----- the board: at the start something he did well (else how the game ended), then the moments -----
  const [start] = useState(() => {
    const g = good && analysis.moves.find((x) => x.ply === good.ply);
    const last = analysis.moves.at(-1);
    return g ? { fen: g.fenBefore, line: [g.uci], mark: badgeFor(g.uci.slice(2, 4), g.label, good.what === 'brilliant' || good.what === 'great' ? good.what : null) }
      : { fen: last?.fenAfter ?? '', line: [] as string[], mark: null };
  });
  const atStart = stage === 'hello' || !m;
  const study = useStudy(test ? {
    startFen: test.fen, line: [test.uci, ...test.line], at: told ? 1 : 0, bottom: m!.color, open: told,
    why: { at: 1, input: { fen: test.fen, played: test.uci, mine: true } },
    marks: (at): BoardShape[] => (at === 1 && test.line[0] ? [{ orig: test.line[0].slice(0, 2), dest: test.line[0].slice(2, 4), brush: 'red' }] : []),
    save: { label: 'A test of the coach', source: 'game' },
  } : {
    startFen: atStart ? start.fen : m.fenBefore,
    line: atStart ? start.line : onPlayed ? [m.uci, ...m.refutation] : m.best.line,
    at: atStart ? start.line.length : onPlayed && step ? stepAt(step) : 0,
    bottom: m?.color ?? game.playerColor,
    open: !atStart && (stage === 'why' || stage === 'end'),
    ...(m && onPlayed ? { why: { at: 1, input: { fen: m.fenBefore, played: m.uci, mine: true, loss: m.cost, ...(m.prev ? { prev: { fen: m.prev.fen, uci: m.prev.uci } } : {}) } } } : {}),
    marks: (at): BoardShape[] => (onPlayed ? (step && at === stepAt(step) ? stepShapes(step) : []) : m && at === 0 ? [{ orig: m.best.uci.slice(0, 2), dest: m.best.uci.slice(2, 4), brush: 'green' }] : []),
    save: { label: `From a lesson: move ${m?.moveNumber ?? 1}`, source: 'game', ...(m ? { gameId: m.gameId, ply: m.ply } : { gameId: game.id }) },
  });
  // a line the coach plays out ("if they take back…") starts before his move, after it, or where the board stands: the first two
  // may be on the other one of the two lines
  const [wanted, setWanted] = useState<{ fen: string; moves: string[]; other?: true } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    if (study.playLine(wanted.fen, wanted.moves) || wanted.other || stage !== 'why') return setWanted(null);
    look({ line: onPlayed ? 'better' : 'played' });
    setWanted({ ...wanted, other: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  function showStep(i: number) {
    look({ step: i, seen: Math.max(sight.seen, i + 1), line: 'played' });
    // he may have walked on from this step's board: back to it
    if (study.astray) study.backToLine();
    study.go(stepAt(steps[i]));
  }

  // ----- while he looks for the answer: only what he may see and move. An arrow counts as a move -----
  const ask = askView(lesson);
  function onArrow(from: string, to: string) {
    if (!m || !ask) return;
    if (stage === 'mind') {
      const whose = arrowOwner(ask.fen, from, m.color);
      if (!whose || from + to === m.uci.slice(0, 4)) return;
      // his own piece: "this is what I wanted"; one of theirs: "this is what I was worried about". The move is known then
      const at = whose === 'mine' ? planBoard(m) : fearBoard(m);
      const uci = at && arrowMove(at, from, to);
      act({ type: 'mind', mind: whose === 'mine' ? 'win' : 'fear', ...(uci ? { ahead: uci } : {}) });
      return;
    }
    const uci = ask.movable === 'none' ? null : arrowMove(ask.fen, from, to);
    if (uci) answer(uci);
  }

  // ----- he talks to the coach: what the talk needs to know of the page as it stands now -----
  const talk = useTalk({
    run: running, words: running.words, look: running.look, setStyle,
    about: () => ({ gameId: m?.gameId ?? game.id }),
    page: () => ({
      can: canPress, facts: factsOf(from, (from.id === game.id ? analysis : analyses[from.id])?.moves, m), fen: board.fen,
      ...(coachLines.length ? { last: coachLines.at(-1)!.text } : {}),
      ...(study.open ? { sees: { fen: study.fen, ...(study.at > 0 ? { last: study.steps[study.at - 1].uci.slice(2, 4) } : {}) } } : {}),
    }),
    press: pressFor,
    show: (fen, moves) => setWanted({ fen, moves }),
    see: (fens) => {
      if (!study.open || fens.includes(study.fen)) return;
      const at = fens.map((f) => (f === study.startFen ? 0 : study.steps.findIndex((s) => s.fen === f) + 1 || -1)).find((k) => k >= 0);
      if (at !== undefined) study.go(at);
    },
  });

  // ----- what the coach has said, on the screen and aloud -----
  const part = stage === 'hello' ? `hello ${style}` : stage === 'end' ? 'end' : test ? `t${lesson.i}.${lesson.test!.k}` : `m${lesson.i}`;
  const said = linesOf(lesson, part, {
    mind: (mind, words) => act({ type: 'mind', mind, words }),
    move: (uci) => { if (lesson.demo) act({ type: 'again' }); answer(uci); },
    hint: () => act({ type: 'hint' }),
  });
  // up to the reason; what is said later stands where the talk was then: under the steps he had seen, or at the very end
  const lines: TalkLine[] = said.filter((l) => l.id <= (lesson.told ?? Infinity));
  /** He looks at a reason once more: nothing was said on the way to it, and nothing is read aloud. */
  const revisit = stage === 'why' && !lines.length;
  if (stage === 'why' && lesson.joke) lines.push({ key: `${part}:joke`, who: 'coach', text: lesson.joke });
  const allSeen = stage === 'why' && sight.seen >= steps.length;
  const since = said.filter((l) => l.id > (lesson.told ?? Infinity));
  const under = useRef(new Map<string, number>());
  for (const l of since) if (!under.current.has(l.key)) under.current.set(l.key, stage === 'why' && !allSeen ? sight.seen : Infinity);
  const last = since.filter((l) => under.current.get(l.key) === Infinity);
  const after: TalkLine[] = [];
  if (allSeen && lesson.habit) after.push({ key: `${part}:habit`, who: 'coach', text: lesson.habit });
  if (allSeen && sight.told && m?.spot) after.push({ key: `${part}:more`, who: 'coach', text: LECTURE[m.spot] });
  const over = stage === 'end' ? overAll() : null;
  if (over) after.push({ key: 'end:over', who: 'coach', text: over });

  // the board shows no reason for the better move: with a key the coach's AI says what it sees there, once
  const bare = stage === 'why' && !revisit && m?.why.bare ? momentId(m) : null;
  const reasoned = useRef(new Set<string>());
  const { reason } = talk;
  useEffect(() => {
    if (!bare || reasoned.current.has(bare)) return;
    reasoned.current.add(bare);
    reason();
  }, [bare, reason]);

  const { aloud } = talk;
  const coachLines = [
    ...lines.filter((l) => l.who === 'coach').map((l) => ({ key: l.key, text: l.text })),
    ...(stage === 'why' && !revisit ? steps.slice(0, sight.seen).map((s, i) => ({ key: `${part}:step${i}`, text: s.text })) : []),
    ...after.map((l) => ({ key: l.key, text: l.text })),
    ...since.filter((l) => l.who === 'coach').map((l) => ({ key: l.key, text: l.text })),
  ];
  useSpoken(talk, !!settings.coachAloud, coachLines, [placeOf(lesson), sight.seen, sight.told, said.filter((l) => l.who === 'you').length].join('|'), stage === 'hello');

  /** From a few lessons on: how he thinks, counted over all of them. */
  function overAll(): string | null {
    const habit = lessonsSoFar(records)?.habit;
    return habit ? `Over your ${records.length} lessons, this came up most: ${habitWords(habit)}.` : null;
  }

  // ----- the one gold button -----
  const review = `/games/${game.id}${m && !run?.extra && m.gameId === game.id ? `?ply=${m.ply}` : ''}`;
  const end = stage === 'end' ? ending(lesson) : null;
  const next = () => act({ type: 'next' });
  const gold = ((): { label: string; press: () => void } | null => {
    switch (stage) {
      case 'hello': return m ? { label: 'Start', press: () => act({ type: 'start' }) } : null;
      case 'show': return lesson.demo ? { label: 'Go on', press: next } : null;
      case 'find': return lesson.demo && !triesUsed(lesson) ? { label: 'Try again', press: () => act({ type: 'again' }) } : null;
      case 'why': return !allSeen ? { label: 'Go on', press: () => showStep(sight.seen) }
        : { label: lesson.over ? 'Back to the end' : lesson.i + 1 < lesson.moments.length ? 'Next moment' : 'See how it went', press: next };
      case 'test': return told ? { label: lesson.test!.k + 1 < lesson.test!.list.length ? 'Next one' : 'Back to the lesson', press: next } : null;
      default: return null;
    }
  })();
  /** What he can also ask for in words, and what then happens: the same as with its button. */
  const canPress: Partial<Record<PageButton, boolean>> = {
    gold: !!gold, better: stage === 'why', tell: stage === 'why' && (!allSeen || (!!m?.spot && !sight.told)),
    test: stage === 'why' && !!tests?.length && !run?.tests, more: stage === 'why' && !!more, practise: !!end?.practise,
  };
  function pressFor(b: PageButton) {
    if (b === 'gold' || (b === 'tell' && !allSeen)) gold?.press();
    else if (b === 'tell') look({ told: true });
    else if (b === 'better' && m) {
      act({ type: 'reply', text: running.words().talk.better(writeMove(m.fenBefore, m.best.uci)) });
      look({ line: 'better' });
    } else if (b === 'test' && tests?.length) act({ type: 'test', tests });
    else if (b === 'more' && more) act({ type: 'more', moment: more });
    else if (b === 'practise' && end?.practise) navigate(puzzlesLink({ aims: [end.practise] }));
  }
  const canHelp = stage === 'find' && !lesson.busy && !lesson.demo;
  useSessionKeys((k) => {
    if (k === 'Enter' || k === ' ') { if (!gold) return false; gold.press(); return true; }
    const n = Number(k);
    if (stage === 'mind' && MINDS[n - 1]) { act({ type: 'mind', mind: MINDS[n - 1].id }); return true; }
    if (canHelp && k.toLowerCase() === 'h') { act({ type: 'hint' }); return true; }
    if (canHelp && k.toLowerCase() === 'a') { showMe(); return true; }
    if (test && !told && (n === 1 || n === 2)) { act({ type: 'guess', yes: n === 1 }); return true; }
    return false;
  });

  // ----- the board frame -----
  const from = m && m.gameId !== game.id ? games.find((g) => g.id === m.gameId) ?? game : game;
  const played = m && (m.gameId === game.id ? analysis : analyses[m.gameId])?.moves.find((x) => x.ply === m.ply);
  // what the coach's sentences name is drawn while they stand there
  const drawn = ask ? null : drawingFor(study.board.fen, talk.drawing);
  const shapes: BoardShape[] = drawn ? [...drawn.arrows.map((a) => ({ orig: a.from, dest: a.to, brush: a.color })), ...drawn.squares.map((q) => ({ orig: q.square, brush: q.color }))] : [];
  const board = { ...study.board, ...(ask ? { fen: ask.fen, lastMove: ask.last, movable: ask.movable, shapes: ask.shapes } : shapes.length ? { shapes: [...(study.board.shapes ?? []), ...shapes] } : {}) };
  const own = !ask && !study.astray && !study.why.view;
  const onMark = own && study.at === 1 && !atStart && stage === 'why';
  const markAt = !m ? '' : (onPlayed ? m.uci : m.best.uci).slice(2, 4);
  const markLabel = onPlayed ? played?.label : 'best';
  const badge = atStart ? start.mark : onMark ? badgeFor(markAt, markLabel) : null;
  const colour = onMark ? squareColorFor(markLabel) : undefined;
  /** A few words over the board: which position he sees. Only on the lesson's own line, at its first two boards. */
  const tag = ask?.tag ?? (!own || study.at > 1 ? undefined
    : test ? ['A made-up position', 'After the move'][study.at]
      : stage === 'why' ? ['Before your move', onPlayed ? 'After your move' : 'After the better move'][study.at] : undefined);
  const material = materialOf(board.fen);
  const top: Color = study.bottom === 'white' ? 'black' : 'white';
  const bar = (c: Color, withTag: boolean) => {
    const me = c === from.playerColor;
    return (
      <PlayerBar color={c} name={me ? from.playerName : from.opponentName} rating={me ? from.playerRating : from.opponentRating} you={me} material={material[c]}
        tag={withTag && tag ? <span className={cx('shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold', ask ? 'border-accent text-accent' : 'border-line text-muted')} data-lesson-tag>{tag}</span> : undefined} />
    );
  };

  /** The coach looks something up, or thinks. */
  const waiting = lesson.busy || talk.busy === 'look' ? LOOKING : talk.busy === 'think' ? THINKING : false;
  /** The steps of the reason, and what was said between them. */
  const parts: { first: number; upTo: number; lines: TalkLine[] }[] = [];
  for (let k = 1, first = 0; stage === 'why' && k <= sight.seen; k++) {
    const here = since.filter((l) => under.current.get(l.key) === k);
    if (!here.length && k < sight.seen) continue;
    parts.push({ first, upTo: k, lines: here });
    first = k;
  }

  const small = PANEL_BAR;
  const goldButton = gold && (
    <button key="gold" type="button" className={PANEL_GOLD} onClick={gold.press} title="Enter or the space bar" data-gold>
      {gold.label === 'Try again' ? <RotateCcw size={16} aria-hidden /> : <ArrowRight size={16} aria-hidden />} {gold.label}
    </button>
  );
  // every button has a name of its own (`key`): the one he pressed is gone at the next question, and Enter cannot press the next
  const controls = ((): ReactNode => {
    switch (stage) {
      case 'hello': return goldButton || <DayNext part="coach" finished panel or={<Link to={review} className={PANEL_GOLD} data-gold><ArrowLeft size={16} aria-hidden /> Back to the game</Link>} />;
      case 'show': return goldButton || <button key="unsure" type="button" className={small} disabled={lesson.busy} onClick={() => act({ type: 'notSure' })}>I'm not sure</button>;
      case 'find': return goldButton || (
        <>
          <button key="hint" type="button" className={small} disabled={!canHelp || run?.hint} onClick={() => act({ type: 'hint' })} title="Lights the piece to look at (H)"><Lightbulb size={15} aria-hidden /> Hint</button>
          <button key="show" type="button" className={small} disabled={!canHelp} onClick={showMe} title="The coach shows it (A)"><Eye size={15} aria-hidden /> Show me</button>
        </>
      );
      case 'test': if (test && !told) {
        return (
          <>
            <button key="yes" type="button" className={small} onClick={() => act({ type: 'guess', yes: true })} title="Key 1">{TEST_ANSWERS[test.ask].yes}</button>
            <button key="no" type="button" className={small} onClick={() => act({ type: 'guess', yes: false })} title="Key 2">{TEST_ANSWERS[test.ask].no}</button>
          </>
        );
      }
      // falls through: the answer is out, as at the reason
      case 'why': return studyBar(study, goldButton);
      case 'end': return (
        <>
          {!ofDay && <Link to={`/games/${game.id}`} className={small}><ArrowLeft size={15} aria-hidden /> Back to the game</Link>}
          <DayNext part="coach" finished panel
            or={end?.practise ? <Link to={puzzlesLink({ aims: [end.practise] })} className={PANEL_GOLD} title={SPOTS[end.practise].name} data-gold><Target size={16} aria-hidden /> Practise this</Link> : null} />
        </>
      );
      default: return null;
    }
  })();

  return (
    <BoardFrame
      rail={<StudyRail study={study} locked="Opens when you have answered" />}
      evalBar={<StudyEvalBar study={study} />}
      top={bar(top, true)}
      bottom={bar(study.bottom, false)}
      onWheelStep={study.wheel}
      board={(
        <Board
          key={atStart ? 'start' : lesson.i}
          {...board}
          {...(ask ? { onMove: (a: string, b: string, p?: string) => answer(a + b + (p ?? '')) } : {})}
          onArrow={ask ? onArrow : undefined}
          highlights={ask ? ask.highlights : colour ? [{ square: markAt, color: colour }] : []}
          badge={badge}
        />
      )}
      side={(
        // the reason comes a step at a time and he plays it through: as tall as the board, so the button stands still
        <SidePanel
          tall={stage === 'why' || !!told}
          back={ofDay ? { to: '/', label: 'Train' } : { to: review, label: 'the review' }}
          title="Your lesson"
          badge={<Dots lesson={lesson} />}
          head={<DayLine className="mt-1.5" />}
          right={<TalkMenu style={style} onStyle={setStyle} talk={talk} />}
          moves={stage === 'why' ? (
            <StudyMoves study={study} back="Back to the lesson" head={(
              <Segmented wide small className="my-1" label="Which moves the board plays" value={sight.line} onChange={(line) => look({ line })}
                options={[{ value: 'played', label: 'Your move' }, { value: 'better', label: 'The better move' }]} />
            )} />
          ) : told ? <StudyMoves study={study} back="Back to the test" /> : undefined}
          controls={controls}
          foot={m && (
            <div className="shrink-0 space-y-2.5 border-t border-line px-3 py-2.5" data-lesson-foot>
              {stage === 'mind' && <MindAnswers onPick={(mind) => act({ type: 'mind', mind })} />}
              {talk.problem && <p className="text-sm text-muted" role="status">{talk.problem}</p>}
              <TalkBox onSend={talk.say} placeholder={`${BOX[stage]}…`} mic={talk.mic} onEmpty={gold?.press} />
            </div>
          )}
        >
          <div className="space-y-3 px-3 py-3" data-lesson={stage}>
            {(lines.length > 0 || (!since.length && waiting)) && <Talk lines={lines} waiting={!since.length && waiting} />}

            {stage === 'hello' && (
              <div className="cc-say space-y-1.5 border-t border-line pt-3" style={{ animationDelay: '900ms' }} data-tone>
                <p className="text-sm text-muted">How should I talk to you?</p>
                <Segmented wide label="How the coach talks" value={style} onChange={setStyle} options={STYLES.map((x) => ({ value: x.id, label: x.name, title: x.what }))} />
                <p className="text-sm text-muted">{STYLES.find((x) => x.id === style)!.what}</p>
                {aloud.can && <Toggle label="Read it aloud" help={settings.coachVoice === 'chosen' ? undefined : 'With the voice of your computer'} checked={!!settings.coachAloud} onChange={(v) => void saveSettings({ coachAloud: v })} />}
              </div>
            )}

            {stage === 'why' && m && (
              <>
                {revisit && <p className="text-[15px] font-semibold">Move {m.moveNumber}: {m.color === 'black' ? '...' : ''}{m.san}</p>}
                {parts.map((p) => (
                  <Fragment key={p.first}>
                    <WhySteps first={p.first} steps={steps.slice(p.first, p.upTo)} on={onPlayed && !study.astray && step && study.at === stepAt(step) ? sight.step : null} onPick={showStep} />
                    {p.lines.length > 0 && <Talk lines={p.lines} waiting={p.upTo === sight.seen && !last.length && waiting} />}
                  </Fragment>
                ))}
                {allSeen && (
                  <>
                    <Question q={questionOf(m)} lead="The question that catches it" />
                    {after.length > 0 && <Talk lines={after} />}
                    <div className="cc-say flex flex-wrap gap-1.5">
                      {m.spot && !sight.told && <button type="button" className={PANEL_SMALL} onClick={() => look({ told: true })}><BookOpen size={14} aria-hidden /> Tell me more</button>}
                      {!!tests?.length && !run?.tests && <button type="button" className={PANEL_SMALL} onClick={() => act({ type: 'test', tests })} title="The coach changes one thing on the board: does the move work now?" data-test-me><FlaskConical size={14} aria-hidden /> Test me</button>}
                      {more && <button type="button" className={PANEL_SMALL} onClick={() => act({ type: 'more', moment: more })} title="A position from another of your games, with the same kind of mistake"><CopyPlus size={14} aria-hidden /> One more like it</button>}
                    </div>
                  </>
                )}
              </>
            )}

            {stage === 'end' && end && (
              <>
                {end.question && <Question q={end.question} />}
                {after.length > 0 && <Talk lines={after} />}
                <MomentList lesson={lesson} onPick={(i) => act({ type: 'goto', i })} />
                {end.practise && !ofDay && <p className="text-sm text-muted">To practise now: {SPOTS[end.practise].name.toLowerCase()}. Ten positions.</p>}
                {kept && <p className="text-sm text-bad" role="status">This lesson could not be saved: {kept}</p>}
              </>
            )}
            {last.length > 0 && <Talk lines={last} waiting={waiting} />}
            {justSaid(lesson) && !waiting && !(stage === 'why' && sight.seen > 1) && <NotThat onPress={() => act({ type: 'notThat' })} />}
            <Newest on={`${stage}|${lesson.i}|${said.length}|${sight.seen}|${after.length}|${!!waiting}|${allSeen && !!tests?.length}|${allSeen && !!more}`} />
          </div>
          {study.open && (study.engineOn || study.why.open) && <div className="border-t border-line"><StudyLines study={study} /></div>}
        </SidePanel>
      )}
    />
  );
}
