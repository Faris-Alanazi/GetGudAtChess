// The Progress page (/progress): a page to look at, nothing here starts a training (the Train page does that). Overview
// answers where he is going, why he loses, how good each part of his game is and whether the training works. This week,
// the months and the openings have tabs of their own, kept in the address (?tab=).
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, CalendarDays, CalendarRange, Cpu, Download, ListTree, Target } from 'lucide-react';
import { useApp } from '../../store/useApp';
import { AskCoach } from '../../coach/talk/AskCoach';
import { eligibleGames } from '../../eval';
import { Button, EmptyState, Page, Segmented } from '../kit';
import { MonthByMonth } from './MonthByMonth';
import { OpeningResults } from './OpeningResults';
import { PartsOfMyGame } from './PartsOfMyGame';
import { StillCounting } from './StillCounting';
import { ThisWeek } from './ThisWeek';
import { WhereAmIGoing } from './WhereAmIGoing';
import { WhyILose } from './WhyILose';
import { Working } from './Working';
import { useReadBook } from './useReadBook';

type Tab = 'overview' | 'week' | 'months' | 'openings';
const TABS: Tab[] = ['overview', 'week', 'months', 'openings'];
const asTab = (v: string | null): Tab => TABS.find((t) => t === v) ?? 'overview';

export default function EvaluationPage() {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const [params, setParams] = useSearchParams();
  const tab = asTab(params.get('tab'));
  const now = useMemo(() => Date.now(), []);
  // the known openings: a book move is not counted as a slip, as on the game report
  const book = useReadBook();
  // blitz and rapid games the engine has looked at: all the numbers but the ratings and the openings come from them
  const counted = useMemo(() => eligibleGames(games, analyses, 'all').length, [games, analyses]);

  if (!games.length) {
    return (
      <Page title="Progress">
        <EmptyState
          icon={BarChart3}
          title="No games yet"
          text="Bring in your chess.com games first. Then the engine checks them and this page fills up."
          action={
            <Link to="/welcome">
              <Button variant="primary" icon={Download}>Bring in my games</Button>
            </Link>
          }
        />
      </Page>
    );
  }

  const anyAnalysed = games.some((g) => analyses[g.id]);
  const tabs = (
    <Segmented<Tab>
      label="Part of the page"
      value={tab}
      onChange={(v) => setParams(v === 'overview' ? {} : { tab: v }, { replace: true })}
      options={[
        { value: 'overview', label: 'Overview', icon: Target },
        { value: 'week', label: 'This week', icon: CalendarDays },
        { value: 'months', label: 'Months', icon: CalendarRange },
        { value: 'openings', label: 'Opening results', icon: ListTree },
      ]}
    />
  );

  const notAnalysed = (
    <EmptyState
      icon={Cpu}
      title={anyAnalysed ? 'No analysed blitz or rapid games yet' : 'Your games are not analysed yet'}
      text={
        anyAnalysed
          ? 'Bullet, daily and very short games are not counted here.'
          : 'The engine needs to analyse your games before this page can show how you play.'
      }
      action={
        <Link to="/analyse">
          <Button variant="primary" icon={Cpu}>Analyse my games</Button>
        </Link>
      }
    />
  );

  return (
    <Page title="Progress" subtitle="How you are doing, from your real games." tabs={tabs}>
      <StillCounting />

      {tab === 'overview' && (
        <>
          <WhereAmIGoing now={now} />
          {!counted ? notAnalysed : (
            <>
              <WhyILose now={now} />
              <PartsOfMyGame />
              <Working />
            </>
          )}
        </>
      )}

      {tab === 'week' && (!counted ? notAnalysed : book !== undefined && <ThisWeek now={now} book={book} />)}
      {tab === 'months' && (!counted ? notAnalysed : book !== undefined && <MonthByMonth now={now} book={book} />)}
      {tab === 'openings' && book !== undefined && <OpeningResults book={book} />}

      <AskCoach />
    </Page>
  );
}
