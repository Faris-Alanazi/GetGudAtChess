import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BarChart3, CircleHelp, Cpu, Dumbbell, GraduationCap, Grid3x3, ListChecks, Loader2, Settings as SettingsIcon, Swords, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from './store/useApp';
import { useAutoCheck, useAutoGameCheck } from './store/autoSync';
import { useFillOpponentSides } from './store/opponentSides';
import { useCatchUpBrilliants } from './store/brilliantCatchUp';
import TrainHub from './ui/train/TrainHub';
import { NotationPage } from './ui/train/notation/NotationPage';
import CoursePage from './ui/course/CoursePage';
import PuzzlesPage from './ui/puzzles/PuzzlesPage';
import RushPage from './ui/puzzles/RushPage';
import WinItPage from './ui/winit/WinItPage';
import GamesPage from './ui/games/GamesPage';
import GameView from './ui/games/GameView';
import AddGamePage from './ui/games/add/AddGamePage';
import AddBoardPage from './ui/games/add/AddBoardPage';
import EvaluationPage from './ui/evaluation/EvaluationPage';
import PlayPage from './ui/play/PlayPage';
import BoardLabPage from './ui/boardlab/BoardLabPage';
import CoachPage from './coach/CoachPage';
import SettingsPage from './ui/settings/SettingsPage';
import AnalysePage from './ui/analyse/AnalysePage';
import WelcomePage from './ui/welcome/WelcomePage';
import { RunLine, useResumeRun } from './ui/analyse/RunLine';
import ServerBanner from './ui/analyse/ServerBanner';
import { Button, EmptyState } from './ui/kit';
import { FocusButton, setFullScreen, useFocus, useFocusSync } from './ui/kit/focus';
import { PenGuard } from './ui/board/BoardTools';
import { APP_NAME, Logo } from './ui/brand/Logo';
import { NAV, navOf, oldAddress, showsBrand, type NavId } from './ui/nav';
import { QUESTIONS_TITLE, QuestionsModal } from './ui/framework/QuestionsModal';

const ICONS: Record<NavId, LucideIcon> = {
  play: Swords, train: Dumbbell, coach: GraduationCap, games: ListChecks, board: Grid3x3, progress: BarChart3, settings: SettingsIcon,
};

/**
 * Wide screens: the menu, one level. At the bottom: the three questions, which open over any page (in the middle of a
 * game too), and the engine-run line while a run is on. No counts on the items: a number that never reaches zero only
 * crowds the menu.
 */
function SideBar() {
  const { pathname, search } = useLocation();
  const on = navOf(pathname, search);
  const [questions, setQuestions] = useState(false);
  return (
    <nav className="sticky top-0 hidden h-screen w-48 shrink-0 flex-col border-r border-line/70 bg-sunk px-3 py-4 md:flex" aria-label="Main">
      <div className="mb-4 flex items-center gap-2.5 px-3">
        <Logo size={40} />
        <span className="text-sm font-semibold tracking-tight">{APP_NAME}</span>
      </div>
      <ul className="min-h-0 space-y-1 overflow-y-auto">
        {NAV.map(({ id, to, label }) => {
          const Icon = ICONS[id];
          const lit = on === id;
          return (
            <li key={id}>
              <Link
                to={to}
                aria-current={lit ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
                  lit ? 'bg-raised font-medium text-ink ring-1 ring-line' : 'text-muted hover:bg-raised/60 hover:text-ink'
                }`}
              >
                <Icon size={19} className={lit ? 'text-accent' : ''} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto space-y-2 pt-3">
        <button
          type="button"
          onClick={() => setQuestions(true)}
          className="flex min-h-9 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] text-muted transition-colors hover:bg-raised/60 hover:text-ink"
        >
          <CircleHelp size={17} aria-hidden />
          {QUESTIONS_TITLE}
        </button>
        <RunLine place="side" />
      </div>
      <QuestionsModal open={questions} onClose={() => setQuestions(false)} />
    </nav>
  );
}

/** Narrow screens: five of them along the bottom, with the engine-run line on top while a run is on. */
function BottomBar() {
  const { pathname, search } = useLocation();
  const on = navOf(pathname, search);
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line/80 bg-sunk/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Main"
    >
      <RunLine place="bar" />
      <ul className="grid grid-cols-5">
        {NAV.filter((n) => n.phone).map(({ id, to, label }) => {
          const Icon = ICONS[id];
          const lit = on === id;
          return (
            <li key={id}>
              <Link
                to={to}
                aria-current={lit ? 'page' : undefined}
                className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] ${lit ? 'text-accent' : 'text-muted'}`}
              >
                <Icon size={20} aria-hidden />
                <span className="max-w-full truncate px-0.5">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Narrow screens: the logo, the name and the way to Settings on top of the main pages (the side menu, which has them, is hidden there). */
function BrandRow() {
  if (!showsBrand(useLocation().pathname)) return null;
  return (
    <div className="flex items-center gap-2 px-4 pt-3 sm:px-6 md:hidden">
      <Logo size={24} />
      <span className="text-sm font-semibold">{APP_NAME}</span>
      <Link to="/settings" aria-label="Settings" className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink">
        <SettingsIcon size={19} aria-hidden />
      </Link>
    </div>
  );
}

/** A small notice when the automatic check brought in new games. */
function AutoNotice() {
  const notice = useAutoCheck((s) => s.notice);
  const dismiss = useAutoCheck((s) => s.dismiss);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(dismiss, 12_000);
    return () => window.clearTimeout(t);
  }, [notice, dismiss]);
  if (!notice) return null;
  return (
    <div
      role="status"
      className="cc-fade-in fixed left-4 right-4 top-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface/95 px-4 py-2 text-sm shadow-lg backdrop-blur"
    >
      <Cpu size={16} className="shrink-0 text-accent" aria-hidden />
      <NavLink to="/games" className="min-w-0 flex-1 hover:underline">{notice}</NavLink>
      <button
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised"
        onClick={dismiss}
        aria-label="Close the notice"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Pages with a board, where full screen makes sense. */
const BOARD_PAGES = ['/play', '/games/', '/board', '/train/'];

/** Full screen: leaves it on pages without a board, and keeps a way out in the corner while it is on. */
function FocusGuard() {
  const { pathname } = useLocation();
  const on = useFocus((s) => s.on);
  const tiles = useFocus((s) => s.tiles);
  const boardPage = BOARD_PAGES.some((p) => pathname === p || pathname.startsWith(p));
  useEffect(() => {
    if (on && !boardPage) void setFullScreen(false);
  }, [on, boardPage]);
  // only where the page has no Full screen tile of its own (the tile leaves full screen itself);
  // bottom left, a corner that is empty on board pages
  if (!on || tiles > 0) return null;
  return <FocusButton compact className="fixed bottom-3 left-3 z-50 shadow-lg" />;
}

function NotFound() {
  return (
    <div className="p-6">
      <EmptyState
        title="This page does not exist"
        text="The link may be old."
        action={
          <NavLink to="/">
            <Button variant="primary" icon={Dumbbell}>Go to Train</Button>
          </NavLink>
        }
      />
    </div>
  );
}

/** An address from before the pages were grouped into four leads to its new place; anything else is not found. */
function OldAddress() {
  const { pathname, search } = useLocation();
  const to = oldAddress(pathname, search);
  return to ? <Navigate to={to} replace /> : <NotFound />;
}

export default function App() {
  const ready = useApp((s) => s.ready);
  const loadError = useApp((s) => s.loadError);
  const init = useApp((s) => s.init);
  useEffect(() => {
    void init();
  }, [init]);
  useAutoGameCheck(ready && !loadError);
  useResumeRun(ready && !loadError);
  // once: the opponent's side of older analyses, for the Progress page's "the players you face"
  useFillOpponentSides(ready && !loadError);
  // once, after that: the deep Brilliant check for games analysed before it existed (2 engines, in the background)
  useCatchUpBrilliants(ready && !loadError);
  useFocusSync();
  const focus = useFocus((s) => s.on);
  // Once: from the older sound sets to the app's own (Dec 2026; "Off" stays off). After that the player's choice stays.
  useEffect(() => {
    if (!ready || loadError) return;
    const st = useApp.getState();
    if (!st.settings.ownSounds) void st.saveSettings({ ownSounds: true, ...(st.settings.soundSet === 'off' ? {} : { soundSet: 'walnut' as const }) });
  }, [ready, loadError]);

  return (
    <BrowserRouter>
      <div className="flex min-h-full">
        {!focus && <SideBar />}
        <FocusGuard />
        <PenGuard />
        {/* max-[379px]: a grid cell holding a board may shrink. The board keeps the height it was last drawn at
            and is square, so without this a one-column grid stays as wide as the board once was and, after the
            screen got narrower (phone turned back upright), the page stayed wider than the screen. */}
        <main className="min-w-0 flex-1 max-[379px]:[&_.grid>*:has(.cc-board)]:min-w-0">
          <ServerBanner />
          <BrandRow />
          {!ready ? (
            <div className="flex h-[70vh] items-center justify-center gap-3 text-muted">
              <Loader2 className="animate-spin" size={20} aria-hidden /> Loading…
            </div>
          ) : loadError ? (
            <div className="p-6">
              <EmptyState
                title="Could not load your saved data"
                text={`${loadError}. Is the app still running? Start it again with the GetGudAtChess start file.`}
                action={<Button variant="primary" onClick={() => location.reload()}>Try again</Button>}
              />
            </div>
          ) : (
            <Routes>
              <Route path="/" element={<TrainHub />} />
              <Route path="/train/puzzles" element={<PuzzlesPage />} />
              <Route path="/train/rush" element={<RushPage />} />
              <Route path="/train/win" element={<WinItPage />} />
              <Route path="/train/notation" element={<NotationPage />} />
              <Route path="/train/openings" element={<CoursePage />} />
              <Route path="/train/openings/:lineId" element={<CoursePage />} />
              <Route path="/play" element={<PlayPage />} />
              <Route path="/coach" element={<CoachPage />} />
              <Route path="/games" element={<GamesPage />} />
              <Route path="/games/add" element={<AddGamePage />} />
              <Route path="/games/add/board" element={<AddBoardPage />} />
              <Route path="/games/:id" element={<GameView />} />
              <Route path="/analyse" element={<AnalysePage />} />
              <Route path="/board" element={<BoardLabPage />} />
              <Route path="/progress" element={<EvaluationPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/welcome" element={<WelcomePage />} />
              <Route path="*" element={<OldAddress />} />
            </Routes>
          )}
        </main>
        {ready && !loadError && <AutoNotice />}
        {!focus && <BottomBar />}
      </div>
    </BrowserRouter>
  );
}
