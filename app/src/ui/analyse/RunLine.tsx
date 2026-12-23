import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Cpu, Pause } from 'lucide-react';
import { useRun } from './runStore';
import { runLinePct, runLineWords, showsRunLine } from './runLineParts';

/**
 * The analysis run, shown inside the menus so it never covers the page: a small box in the side menu
 * (wide screens) or a slim strip on top of the bottom menu (narrow screens). Tapping it opens the full view.
 */
export function RunLine({ place }: { place: 'side' | 'bar' }) {
  const status = useRun((s) => s.status);
  const progress = useRun((s) => s.progress);
  const problem = useRun((s) => s.problem);
  const { pathname } = useLocation();
  if (!showsRunLine(status, pathname)) return null;

  const words = runLineWords(status, problem);
  const count = `${progress?.done ?? 0}/${progress?.total ?? 0}`;
  const title = 'The engine is checking your games. Tap to see more.';
  const icon = status === 'paused'
    ? <Pause size={15} className="shrink-0 text-warn" aria-hidden />
    : <Cpu size={15} className="shrink-0 animate-pulse text-accent" aria-hidden />;
  const bar = (
    <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-raised" aria-hidden>
      <span className="block h-full bg-accent" style={{ width: `${runLinePct(progress)}%` }} />
    </span>
  );

  if (place === 'bar') {
    // cc-run-strip: index.css makes room for this row above the bottom menu (--bar-h)
    return (
      <Link to="/analyse" title={title} className="cc-run-strip flex h-9 items-center gap-2 border-b border-line/60 px-4 text-xs">
        {icon}
        <span className="shrink-0 tabular">{words} {count}</span>
        {bar}
        <ChevronRight size={14} className="shrink-0 text-muted" aria-hidden />
      </Link>
    );
  }
  return (
    <Link to="/analyse" title={title} className="block rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-raised/60">
      <span className="flex items-center gap-2">
        {icon}
        <span className="min-w-0 truncate">{words}</span>
      </span>
      <span className="mt-2 flex items-center gap-2">
        {bar}
        <span className="shrink-0 text-xs text-muted tabular">{count}</span>
      </span>
    </Link>
  );
}

/** After a page refresh: carries on with a run that was going. */
export function useResumeRun(on: boolean): void {
  const resumeAfterReload = useRun((s) => s.resumeAfterReload);
  useEffect(() => {
    if (on) resumeAfterReload();
  }, [on, resumeAfterReload]);
}
