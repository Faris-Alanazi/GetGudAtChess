// My games (/games): his games and the positions he saved from them, kept in the address (?tab=bookmarks). The coach has a
// page of its own since 23 Dec 2026; old links to his tab lead there.
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Bookmark as BookmarkIcon, Grid3x3, ListChecks, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../../store/useApp';
import { syncChessCom } from '../../store/chesscom';
import { BookmarksTab } from '../bookmarks/BookmarksPage';
import { Button, Page, Segmented, cx } from '../kit';
import { GamesTab } from './GamesList';

type Tab = 'games' | 'bookmarks';
const asTab = (v: string | null): Tab => (v === 'bookmarks' ? v : 'games');
const WHAT: Record<Tab, string> = {
  games: 'Every game you played. Open one to see where it turned.',
  bookmarks: 'The positions you saved.',
};

export default function GamesPage() {
  const [params, setParams] = useSearchParams();
  const tab = asTab(params.get('tab'));
  const username = useApp((s) => s.settings.username);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  async function checkNew() {
    setSyncing(true);
    setMsg({ text: 'Checking chess.com…' });
    try {
      const r = await syncChessCom(username, (text) => setMsg({ text }));
      // syncChessCom only returns when chess.com really answered, so "No new games." is true here.
      setMsg({ text: r.added ? `${r.added} new game${r.added === 1 ? '' : 's'} added.` : 'No new games.' });
    } catch (e) {
      // A refusal or no connection: say exactly that, never "No new games.".
      setMsg({ text: e instanceof Error ? e.message : String(e), bad: true });
    } finally {
      setSyncing(false);
    }
  }

  if (params.get('tab') === 'coach') return <Navigate to="/coach" replace />;
  return (
    <Page
      title="My games"
      subtitle={WHAT[tab]}
      actions={tab === 'games' && (
        <>
          <Link to="/games/add">
            <Button icon={Plus}>Add a game</Button>
          </Link>
          <Button icon={RefreshCw} onClick={checkNew} disabled={syncing || !username} className={syncing ? '[&>svg]:animate-spin' : ''}>
            Check for new games
          </Button>
          <Link to="/board" className="md:hidden">
            <Button icon={Grid3x3}>Analysis board</Button>
          </Link>
        </>
      )}
    >
      {msg && tab === 'games' && <p className={cx('text-sm', msg.bad ? 'text-bad' : 'text-muted')} aria-live="polite">{msg.text}</p>}
      <Segmented<Tab>
        label="My games"
        value={tab}
        onChange={(v) => setParams(v === 'games' ? {} : { tab: v }, { replace: true })}
        options={[
          { value: 'games', label: 'Games', icon: ListChecks },
          { value: 'bookmarks', label: 'Bookmarks', icon: BookmarkIcon },
        ]}
      />
      {tab === 'games' ? <GamesTab /> : <BookmarksTab />}
    </Page>
  );
}
