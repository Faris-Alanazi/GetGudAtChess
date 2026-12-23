// "Why?" on one board: it works only when the player presses the button, with the engine and strength chosen in
// Settings (and the saved analysis first, when the game has one). The logic is in src/why; this ties it to React.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineLine } from '../../contracts/types';
import { EnginePool } from '../../core/engine/pool';
import { workerUrlFor, type EngineKind } from '../../engine/files';
import { budgetsFor } from '../../engine/presets';
import { readEngineSettings } from '../../engine/settings';
import { useApp } from '../../store/useApp';
import type { BoardShape } from '../board/Board';
import { explainCard } from '../../why/turn';
import { cachedLook, type Look, type LookOptions, type Why, type WhyInput, type WhyView } from '../../why/why';
import { shownView } from './view';

export interface WhyState {
  open: boolean;
  toggle: () => void;
  /** The engine is still working. */
  waiting: boolean;
  problem: string | null;
  why: Why | null;
  /** The line whose board is shown, or null: the board stays on the real position until a line is pressed (view.ts). */
  pick: number | null;
  setPick: (i: number | null) => void;
  /** While open and ready: the board to show (its position and arrows). */
  view: WhyView | null;
  shapes: BoardShape[];
}

/** `saved`: lines already worked out for a position (the game's analysis), used before any new search. */
/**
 * `auto`: always on, without a button (the review page's three question rows). It then waits AUTO_WAIT ms on a position
 * before asking the engine, so stepping quickly through the moves never piles up engine work.
 */
export const AUTO_WAIT = 250;
/** One item after another (a session of puzzles): each `item` starts with Why? open or closed; his press counts for that item. */
export interface WhyStart { item: string | number; open: boolean }
const STAYS: WhyStart = { item: '', open: false };
const NONE: readonly { fen: string; lines: EngineLine[]; o: LookOptions }[] = [];
export function useWhy(
  input: WhyInput | null,
  saved: readonly { fen: string; lines: EngineLine[]; o: LookOptions }[] = NONE,
  opts: { auto?: boolean; start?: WhyStart } = {},
): WhyState {
  const set = readEngineSettings(useApp((s) => s.settings));
  const nodes = Math.round(budgetsFor(set.strength).pass2Nodes / 2);
  const start = opts.start ?? STAYS;
  const [pressed, setPressed] = useState<WhyStart>(STAYS);
  const open = !!opts.auto || (pressed.item === start.item ? pressed.open : start.open);
  const [pick, setPick] = useState<number | null>(null);
  const [done, setDone] = useState<{ key: string; why: Why | null; problem: string | null } | null>(null);
  const key = input ? JSON.stringify(input) : '';

  // one engine per page, made on first need, ended with the page or when the engine choice changes
  const pool = useRef<{ kind: EngineKind; pool: EnginePool } | null>(null);
  useEffect(() => () => { pool.current?.pool.terminate(); pool.current = null; }, []);
  const look = useMemo<Look>(() => cachedLook((fen, o) => {
    if (pool.current?.kind !== set.engine) {
      pool.current?.pool.terminate();
      pool.current = { kind: set.engine, pool: new EnginePool(1, workerUrlFor(set.engine, false)) };
    }
    return pool.current.pool.analyse(fen, o);
  }), [set.engine]);
  // answers already worked out on this page, by input: going back to a move shows them at once (until the engine or
  // the strength changes)
  const known = useMemo(() => ({ current: new Map<string, Why | null>() }), [look, nodes]);

  // any move or step puts the board back on the real position, and so does Esc (as on the review)
  useEffect(() => { setPick(null); }, [key]);
  useEffect(() => {
    if (pick == null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPick(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pick]);
  useEffect(() => {
    if (!open || !input || done?.key === key) return;
    const hit = known.current.get(key);
    if (hit !== undefined) { setDone({ key, why: hit, problem: null }); return; }
    let stop = false;
    const go = () => {
      // the saved lines are put first on every run (a move seen before then needs no new search either)
      const run = saved.length ? cachedLook(look, saved) : look;
      // after THEIR move the card speaks to him about the position he faces; after his, about what his move did
      explainCard(input, run, { nodes }).then(
        (why) => { known.current.set(key, why); if (!stop) setDone({ key, why, problem: null }); },
        () => { if (!stop) setDone({ key, why: null, problem: 'The engine could not start.' }); },
      );
    };
    const timer = opts.auto ? setTimeout(go, AUTO_WAIT) : null;
    if (!timer) go();
    return () => { stop = true; if (timer) clearTimeout(timer); };
    // the input itself is in `key`
  }, [open, key, look, nodes, known]);

  const ready = open && done?.key === key ? done : null;
  const why = ready?.why ?? null;
  const view = shownView(why, pick);
  return {
    open,
    toggle: () => { setPressed({ item: start.item, open: !open }); setPick(null); },
    waiting: open && !!input && !ready,
    problem: ready?.problem ?? null,
    why,
    pick,
    setPick,
    view,
    shapes: view ? view.arrows.map((a) => ({ orig: a.from, dest: a.to, brush: a.tone })) : [],
  };
}
