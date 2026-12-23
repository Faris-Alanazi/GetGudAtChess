// The Bookmarks tab of My games (/games?tab=bookmarks): the positions the player saved, newest first. Open one on the free board, ask the coach about it,
// play it out against the bot, go back to its game, add a note, or remove it.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark as BookmarkIcon, GraduationCap, Grid3x3, ListChecks, Swords, Trash2 } from 'lucide-react';
import type { Bookmark } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { EmptyState } from '../kit';
import { MiniBoard } from './MiniBoard';

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const q = (fen: string) => encodeURIComponent(fen);
const LINK = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 text-sm text-ink hover:bg-line/60';

function Row({ b }: { b: Bookmark }) {
  const save = useApp((s) => s.saveBookmark);
  const remove = useApp((s) => s.removeBookmark);
  const [note, setNote] = useState(b.note ?? '');
  const toMove = b.fen.split(' ')[1] === 'b' ? 'Black' : 'White';

  function keepNote() {
    const text = note.trim();
    if (text !== (b.note ?? '')) void save({ ...b, note: text || undefined });
  }

  return (
    <li className="flex flex-col gap-3 rounded-[16px] border border-line/70 bg-surface p-3 sm:flex-row sm:p-4">
      <Link to={`/board?fen=${q(b.fen)}`} aria-label="Open this position on the board" className="self-start">
        <MiniBoard fen={b.fen} orientation={b.orientation} />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{b.label}</p>
        <p className="mt-0.5 text-xs text-muted">{toMove} to move · saved {when(b.createdAt)}</p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={keepNote}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          placeholder="Add a note for yourself"
          aria-label="Your note"
          maxLength={200}
          className="mt-2 min-h-9 w-full rounded-lg border border-line bg-bg px-2.5 text-sm text-ink placeholder:text-muted"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Link className={LINK} to={`/board?fen=${q(b.fen)}`}><Grid3x3 size={15} aria-hidden /> Open</Link>
          <Link className={LINK} to={`/board?fen=${q(b.fen)}&coach=1`}><GraduationCap size={15} aria-hidden /> Ask the coach</Link>
          <Link className={LINK} to={`/play?type=normal&fen=${q(b.fen)}`}><Swords size={15} aria-hidden /> Play from here</Link>
          {b.gameId && (
            <Link className={LINK} to={`/games/${b.gameId}${b.ply !== undefined ? `?ply=${b.ply}` : ''}`}><ListChecks size={15} aria-hidden /> Open the game</Link>
          )}
          <button className={`${LINK} text-bad`} onClick={() => void remove(b.id)}><Trash2 size={15} aria-hidden /> Remove</button>
        </div>
      </div>
    </li>
  );
}

export function BookmarksTab() {
  const bookmarks = useApp((s) => s.bookmarks);
  return bookmarks.length === 0 ? (
    <EmptyState
      icon={BookmarkIcon}
      title="No bookmarks yet"
      text="Press Save beside any board, and its position is kept here."
    />
  ) : (
    <ul className="space-y-3">
      {bookmarks.map((b) => <Row key={b.id} b={b} />)}
    </ul>
  );
}
