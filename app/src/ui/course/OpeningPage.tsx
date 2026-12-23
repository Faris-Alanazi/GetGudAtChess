// One opening (/train/openings/:id) in four tabs: Plan (what it is about), Learn (its lines, move by move), Traps and
// Practice (from memory: one line, or Mixed). This file finds out what they share (ctx.ts) and shows the one chosen.
// As a part of today's 30 minutes (DayOpenings.tsx) it has only the two that part needs: Learn and Practice.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { groupLines } from '../../course/groups';
import { treeNames } from '../../course/names';
import { begun, nextStep } from '../../course/shelf';
import { byCount, statsFor, yourGames } from '../../course/stats';
import { useCourse } from '../../course/store';
import { pathOf, treeOf, type CourseNode } from '../../course/tree';
import type { OpeningDef } from '../../course/types';
import { linesInOrder } from '../../course/walk';
import { shipWorld, worldFirst } from '../../course/worldFile';
import { useBook } from '../../store/book';
import { useApp } from '../../store/useApp';
import { useTrainClock } from '../train/day';
import type { Ctx, DayRun, Tab } from './ctx';
import { Learn } from './Learn';
import { Plan } from './Plan';
import { Practice } from './Practice';
import { Traps } from './Traps';
import './course.css';

interface Props {
  opening: OpeningDef;
  startLine?: string;
  /** Of today's 30 minutes: how it goes on, and the tab the line begins on. */
  day?: DayRun & { tab: Tab };
}

export function OpeningPage({ opening, startLine, day }: Props) {
  // his own choice counts for the day as well (the part of the day measures itself: it goes over several lines)
  useTrainClock(day ? null : 'openings');
  // the opening's worldwide numbers first (a few milliseconds): the order of its lines rests on them
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    void shipWorld(opening.id).then(() => on && setReady(true));
    return () => { on = false; };
  }, [opening.id]);
  return ready ? <Tabs opening={opening} startLine={startLine} day={day} /> : null;
}

function Tabs({ opening, startLine, day }: Props) {
  const tree = treeOf(opening);
  const games = useApp((s) => s.games);
  const progress = useCourse((s) => s.progress);
  const book = useBook();
  const stats = useMemo(() => statsFor(games, opening), [games, opening]);
  // the replies most played worldwide first, in the lists and in the order to learn the lines; else in his own games
  const order = useCallback((n: CourseNode) => worldFirst(n, byCount(yourGames(stats), n)), [stats]);
  const ids = useMemo(() => linesInOrder(tree, order), [tree, order]);
  const groups = useMemo(() => groupLines(tree, order), [tree, order]);
  const names = useMemo(() => (book ? treeNames(book, tree) : null), [book, tree]);

  const [params, setParams] = useSearchParams();
  // an opening whose plan or traps are not written yet leaves those tabs out
  const ofDay = !!day;
  const tabs = useMemo<Tab[]>(() => (ofDay ? ['learn', 'practice'] : [...(opening.plans?.length ? ['plan' as const] : []), 'learn', ...(opening.traps?.length ? ['traps' as const] : []), 'practice']), [opening, ofDay]);
  const [first] = useState<Tab>(() => (!startLine && opening.plans?.length && !begun(opening, progress) ? 'plan' : 'learn'));
  // the address names the tab; a part of the day keeps it here, so its address stays the way in
  const [dayTab, setDayTab] = useState(day?.tab);
  const wish = dayTab ?? params.get('mode') as Tab | null;
  const tab = [wish, first, 'learn' as const].find((t): t is Tab => !!t && tabs.includes(t))!;
  const mixed = !day && params.get('mixed') === '1';
  const setTab = useCallback((t: Tab, mix?: boolean) => (ofDay ? setDayTab(t) : setParams((p) => {
    const next = new URLSearchParams(p);
    next.set('mode', t);
    next.delete('at');
    if (mix === true) next.set('mixed', '1');
    if (mix === false) next.delete('mixed');
    return next;
  }, { replace: true })), [ofDay, setParams]);

  // the link's line, else the one to do next
  const [lineId, setLineId] = useState(() => startLine ?? nextStep(opening, ids, progress, Date.now()).lineId);
  const [walk, setWalk] = useState(() => {
    const sans = pathOf(tree.leafOf.get(lineId)!);
    const at = params.has('at') ? Number(params.get('at')) : opening.reached.length;
    return { sans, at: Number.isInteger(at) && at >= 0 ? Math.min(at, sans.length) : opening.reached.length };
  });

  const openLine = (id: string, at = opening.reached.length) => {
    setLineId(id);
    setWalk({ sans: pathOf(tree.leafOf.get(id)!), at });
  };
  const practise = () => {
    if (day) return setTab('practice');
    const step = nextStep(opening, ids, progress, Date.now());
    if (step.kind === 'refresh' || step.kind === 'practise') setLineId(step.lineId);
    setTab('practice', step.kind === 'mixed');
  };

  const ctx: Ctx = {
    day, opening, tree, tabs, tab, setTab, mixed, stats, order, ids, groups, names, book, progress, lineId, setLineId, walk, setWalk, openLine, practise,
  };
  if (tab === 'plan') return <Plan ctx={ctx} />;
  if (tab === 'traps') return <Traps ctx={ctx} />;
  if (tab === 'practice') return <Practice ctx={ctx} />;
  return <Learn ctx={ctx} />;
}
