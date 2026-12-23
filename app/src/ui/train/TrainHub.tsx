// The Train page (/): today's 30 minutes (day/DayCard.tsx), and under it one grid with every training, to pick one himself.
// Everything stands here once: what costs him most is on the Progress page, the coach has his own page, and so has Play.
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { BookOpen, CircleHelp, Cpu, Download, Eye, Grid3x3, Puzzle, RotateCcw, ShieldCheck, Timer, Trophy, type LucideIcon } from 'lucide-react';
import { FRAMEWORK } from '../../framework/lines';
import { useApp } from '../../store/useApp';
import { useTrainer } from '../../trainer';
import type { Part } from '../../trainer/types';
import { analysedCount, useRun } from '../analyse/runStore';
import { QUESTIONS_TITLE, QuestionsModal } from '../framework/QuestionsModal';
import { Button, Card, Page, Tile } from '../kit';
import { RUSH, puzzlesLink } from '../puzzles/address';
import { whyNot } from '../puzzles/pageWords';
import { MODE_TITLE } from '../puzzles/words';
import { needsWelcome } from '../welcome/steps';
import { DayCard } from './day/DayCard';
import { useDay } from './day/useDay';

/** Every training: its name and what it is for. `needs`: a kind of question that may have nothing to ask yet. */
const TRAININGS: { title: string; icon: LucideIcon; what: string; to: string; needs?: Part | 'rush' }[] = [
  { title: MODE_TITLE.mistakes, icon: RotateCcw, what: 'Fix the moves that cost you games.', to: puzzlesLink({ mode: 'mistakes' }), needs: 'mistakes' },
  { title: MODE_TITLE.puzzles, icon: Puzzle, what: 'Find the best move, at your level.', to: puzzlesLink({ mode: 'puzzles' }), needs: 'puzzles' },
  { title: MODE_TITLE.safe, icon: ShieldCheck, what: 'Stop giving pieces away.', to: puzzlesLink({ mode: 'safe' }), needs: 'safe' },
  { title: MODE_TITLE.look, icon: Eye, what: 'See what every move changes.', to: puzzlesLink({ mode: 'look' }), needs: 'look' },
  { title: 'Win it', icon: Trophy, what: 'Turn winning positions into wins.', to: '/train/win' },
  { title: 'Openings', icon: BookOpen, what: 'Know your first moves by heart.', to: '/train/openings' },
  { title: MODE_TITLE.rush, icon: Timer, what: 'Find moves fast, against the clock.', to: RUSH, needs: 'rush' },
  { title: 'Notation', icon: Grid3x3, what: 'Read the names of squares and moves.', to: '/train/notation' },
];

/** A tile like the others; it opens the three questions and Safe? in a small window. */
function QuestionsTile() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tile icon={CircleHelp} title={QUESTIONS_TITLE} status={FRAMEWORK.map((l) => l.name).join(' · ')} onClick={() => setOpen(true)} />
      <QuestionsModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export default function TrainHub() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const settings = useApp((s) => s.settings);
  const runStatus = useRun((s) => s.status);
  const trainer = useTrainer();
  const day = useDay();
  const running = runStatus === 'running' || runStatus === 'paused';

  // a fresh copy starts with the welcome steps
  if (needsWelcome(settings, games.length)) return <Navigate to="/welcome" replace />;

  return (
    <Page title="Train" subtitle="Practise what goes wrong in your games.">
      {trainer.error && <p className="text-sm text-bad" role="alert">Something could not be read or saved: {trainer.error}</p>}
      {!games.length ? (
        <Card title="Start here" icon={Download}>
          <p className="text-sm">Bring in your chess.com games to find your weak spots.</p>
          <Link to="/welcome" className="mt-3 inline-block">
            <Button variant="primary" icon={Download}>Bring in my games</Button>
          </Link>
        </Card>
      ) : analysedCount(games, analyses) === 0 && !running ? (
        <Card title="Your games are not analysed yet" icon={Cpu}>
          <Link to="/analyse" className="inline-block">
            <Button variant="primary" icon={Cpu}>Analyse my games</Button>
          </Link>
        </Card>
      ) : (
        <DayCard day={day} />
      )}

      <section>
        <h2 className="mb-2 text-base font-semibold">Or pick one yourself</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-trainings>
          {TRAININGS.map(({ title, icon, what, to, needs }) => {
            const why = needs && !trainer.loading ? whyNot(needs, trainer.ready) : '';
            return <Tile key={title} to={to} icon={icon} title={title} status={why ? `${why}.` : what} disabled={!!why} />;
          })}
        </div>
      </section>
      {/* the side menu has it on wider windows */}
      <div className="md:hidden"><QuestionsTile /></div>
    </Page>
  );
}
