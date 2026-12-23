// Learn: the lines of an opening on the study board, so every tool is there (the engine and its score bar, the best
// move, the threat, the explanation of a move, save, flip). The move on the board and its idea, then what comes next:
// the course's own move, or the other side's replies. Any other move may be tried: one the course knows goes on with
// the course's line from there, another is a "What if?", with the way back beside the moves.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronRight, Dumbbell } from 'lucide-react';
import { namesAlong } from '../../course/names';
import { hisMove } from '../../course/stats';
import { useCourse } from '../../course/store';
import { START_FEN } from '../../course/trainer';
import { lineThrough, pathOf, type CourseNode } from '../../course/tree';
import { nextLineOf, nodesOf, playOut, sanAt, splitFrom, uciAt } from '../../course/walk';
import { reveal } from '../frame/reveal';
import { PANEL_GOLD, PANEL_PART, PANEL_SMALL } from '../frame/SidePanel';
import { Badge, cx } from '../kit';
import { useEnter } from '../kit/keys';
import { StudyLines, StudyMoves, studyBar, useStudy } from '../study';
import { POINT_BRUSH } from './colours';
import { isOut, saveAs, type Ctx } from './ctx';
import { CourseFrame } from './frame';
import { Lately } from './Lately';
import { LineList, showLines } from './LineList';
import { VariationName, arrowOf, moveText, shapesOf } from './parts';
import { Replies } from './Replies';

export function Learn({ ctx }: { ctx: Ctx }) {
  const { day, opening, tree, order, ids, book, stats, lineId, setLineId, walk, setWalk, setTab } = ctx;
  const markSeen = useCourse((s) => s.markSeen);

  const own = useMemo(() => playOut(walk.sans), [walk.sans]);
  const ownNodes = useMemo(() => nodesOf(tree, own), [tree, own]);
  const study = useStudy({
    startFen: START_FEN, line: walk.sans, at: walk.at, bottom: opening.side, open: true, save: saveAs(opening),
    marks: (k) => {
      const n = ownNodes[k];
      return n && k > 0 && n.san === own[k - 1].san ? shapesOf(n.draw) : [];
    },
  });
  const { steps, at, fen } = study;
  const nodes = useMemo(() => nodesOf(tree, steps), [tree, steps]);
  const node = nodes[at] ?? null;
  const last = at > 0 ? steps[at - 1] : undefined;
  const byMe = (at % 2 === 1) === (opening.side === 'white');
  const sans = (upTo: number) => steps.slice(0, upTo).map((s) => s.san);

  /** Puts a line on the board with `to` of its moves; the same line again starts there again. */
  const show = (line: string[], to: number) => {
    if (to !== walk.at || line.join(' ') !== walk.sans.join(' ')) return setWalk({ sans: line, at: to });
    study.backToLine();
    study.go(to);
  };
  /** After these moves, which lead to `n`: the course's line from there. */
  const goOn = (moves: string[], n: CourseNode) => {
    const id = lineThrough(n, lineId, order);
    setLineId(id);
    show([...moves, ...pathOf(tree.leafOf.get(id)!).slice(n.ply)], moves.length);
  };
  // he played another move than the line on the board, and the course knows it: the board follows the course from there
  useEffect(() => {
    if (study.astray && node && at === steps.length) goOn(sans(at), node);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study.astray, node, at, steps]);
  // he left the course: "What if?" stands at the top of the panel
  useEffect(() => { if (!node) reveal('[data-what-if]'); }, [node]);
  // a line looked at to its end has been met (Mixed practice draws from those)
  useEffect(() => {
    if (node && at > 0 && !node.children.length) for (const id of node.lineIds) void markSeen(id);
  }, [node, at, markSeen]);
  // his place stays while he looks at another tab
  const place = useRef(walk);
  place.current = study.astray ? walk : { sans: walk.sans, at };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => setWalk(place.current), []);

  /** A row of the list: the line goes on the board from where it leaves the moves there now. */
  const pick = (id: string) => {
    const leaf = tree.leafOf.get(id);
    if (!leaf) return;
    const here = nodes.slice(0, at + 1).reverse().find((n) => n) ?? tree.root;
    setLineId(id);
    show(pathOf(leaf), id === lineId ? opening.reached.length : splitFrom(tree, here, id).ply);
  };
  const play = (san: string) => {
    const uci = uciAt(fen, san);
    if (uci) study.play(uci);
  };

  const [pointed, setPointed] = useState<string | null>(null);
  useEffect(() => setPointed(null), [fen]);
  const pointedUci = pointed && uciAt(fen, pointed);
  const name = useMemo(() => (book && at > 0 ? namesAlong(book, steps.slice(0, at).map((s) => s.fen)).at(-1) : undefined), [book, steps, at]);

  const lineEnd = !!node && !node.children.length;
  // once the minutes of the day are over the gold button is the way to the next part (frame.tsx)
  const out = isOut(ctx);
  const practise = () => setTab('practice', false);
  useEnter(lineEnd && !out ? practise : null);

  let next: ReactNode = null;
  if (!node) {
    const before = nodes[at - 1];
    const instead = byMe ? before?.children[0] : undefined;
    const best = study.engine.lines[0] && sanAt(fen, study.engine.lines[0].uci);
    next = (
      <div className="rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[15px]" data-what-if>
        <p className="font-semibold">What if?</p>
        {best && <p className="mt-1" data-best>{byMe ? 'Their best answer' : 'Your best answer'}: <b>{moveText(at + 1, best)}</b></p>}
        {instead && (
          <button type="button" className="mt-1 text-accent hover:underline" onClick={() => goOn([...sans(at - 1), instead.san], instead)}>
            The course plays {moveText(at, instead.san)}
          </button>
        )}
      </div>
    );
  } else if (lineEnd) {
    const after = nextLineOf(ids, lineId);
    next = (
      <div className="rounded-lg border border-good/40 bg-good/10 p-2.5" data-line-end>
        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-good"><Check size={16} aria-hidden /> End of this line</p>
        <div className="mt-2 flex gap-1.5">
          <button type="button" className={out ? cx(PANEL_SMALL, 'h-9 flex-1 justify-center') : PANEL_GOLD} onClick={practise}><Dumbbell size={15} aria-hidden /> Practise it</button>
          {!day && after !== lineId && (
            <button type="button" className={cx(PANEL_SMALL, 'h-9')} onClick={() => pick(after)}>Next line <ChevronRight size={14} aria-hidden /></button>
          )}
        </div>
      </div>
    );
  } else if (node.children[0].mine) {
    const c = node.children[0];
    // his own habit there; before the opening is reached every game of his would count, other openings too
    const h = at >= opening.reached.length ? hisMove(stats, node) : null;
    next = (
      <div data-next>
        <p className="mb-1 text-[13px] text-muted">Your move</p>
        <button type="button" onClick={() => play(c.san)} onMouseEnter={() => setPointed(c.san)} onMouseLeave={() => setPointed(null)}
          className="grid h-9 w-full grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg border border-info/50 bg-info/10 px-2.5 text-left hover:bg-info/15">
          <b className="text-[15px]">{moveText(at + 1, c.san)}</b>
          <span className="truncate text-[13px] text-muted">
            {h?.top && (h.top.san === c.san ? `you play it: ${h.top.k} of ${h.n}` : `you played ${moveText(at + 1, h.top.san)}: ${h.top.k} of ${h.n}`)}
          </span>
          <ChevronRight size={16} className="text-muted" aria-hidden />
        </button>
      </div>
    );
  } else {
    next = <Replies ctx={ctx} node={node} fen={fen} ply={at + 1} onPlay={play} onPoint={setPointed} />;
  }

  // the course's own move, or one it answers the same way (3.Nd2 for 3.Nc3)
  const known = !!node && !!last && (node.san === last.san || node.also.includes(last.san));
  return (
    <CourseFrame ctx={ctx} study={study} onLines={showLines}
      play={pointedUci && !study.why.open ? { shapes: [...(study.board.shapes ?? []), arrowOf(pointedUci, POINT_BRUSH)] } : undefined}
      under={(
        <div data-move>
          <VariationName title={opening.title} own={ctx.names?.get(tree.byPath.get(opening.reached.join(' '))!)} name={name} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[17px] font-bold">{last ? moveText(at, last.san) : 'The start'}</span>
            {last && <Badge tone={node ? 'neutral' : 'warn'}>{!node ? 'Not in the course' : byMe ? 'Your move' : 'Their move'}</Badge>}
          </div>
          {/* room for two lines, always: the panel under it stands still while he steps through the moves */}
          {(!last || known) && <p key={fen} className="cc-fade-in mt-1.5 min-h-[2.75em] text-[16px] font-semibold leading-snug">{last ? node!.idea : opening.idea}</p>}
          {last && node && !known && <p className="mt-1.5 text-[15px] text-muted">Another move order, back in the course.</p>}
        </div>
      )}
      moves={<StudyMoves study={study} back="Back to the line" />}
      controls={studyBar(study)}>
      {/* room for three replies, also when it is his move: the engine's lines under it keep their place at every step
          (a low window has no room to give away) */}
      <div className={cx(PANEL_PART, '[@media(min-height:850px)]:min-h-[181px]')}>
        {next}
        {node && at <= opening.reached.length && <Lately opening={opening} onShow={(n) => goOn(pathOf(n), n)} />}
      </div>
      <StudyLines study={study} />
      <LineList ctx={ctx} current={lineId} onPick={pick} />
    </CourseFrame>
  );
}
