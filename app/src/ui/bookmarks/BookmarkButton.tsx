// "Bookmark": saves the position on the board so the player can come back to it later (the Bookmarks page).
// Press again to remove it. Mount it next to any board.
import { Bookmark as BookmarkIcon, BookmarkCheck } from 'lucide-react';
import type { Bookmark, Color } from '../../contracts/types';
import { useApp } from '../../store/useApp';

/** Two positions are the same bookmark when the pieces, the side to move and the castling rights match. */
export const samePosition = (a: string, b: string) => a.split(' ').slice(0, 4).join(' ') === b.split(' ').slice(0, 4).join(' ');

export function BookmarkButton({ fen, label, source, gameId, ply, orientation, className = '', compact = false }: {
  fen: string;
  /** Where this is, in plain words: "Normal game against the bot, move 14". */
  label: string;
  source: Bookmark['source'];
  gameId?: string;
  ply?: number;
  orientation?: Color;
  className?: string;
  /** Icon only. */
  compact?: boolean;
}) {
  const saved = useApp((s) => s.bookmarks.find((b) => samePosition(b.fen, fen)));
  const save = useApp((s) => s.saveBookmark);
  const remove = useApp((s) => s.removeBookmark);
  const Icon = saved ? BookmarkCheck : BookmarkIcon;
  const text = saved ? 'Bookmarked' : 'Bookmark';

  function toggle() {
    if (saved) return void remove(saved.id);
    const now = Date.now();
    void save({ id: `bm-${now}-${Math.floor(Math.random() * 1e6)}`, fen, createdAt: now, label, source, gameId, ply, orientation });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={!!saved}
      title={saved ? 'Saved in Bookmarks. Press to remove it.' : 'Save this position to look at later'}
      aria-label={text}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors ${
        saved ? 'border-info/50 bg-info/15 text-info' : 'border-line bg-raised text-muted hover:text-ink'
      } ${className}`}
    >
      <Icon size={15} aria-hidden />
      {/* On a phone the row of board tools is tight: the icon alone (the name stays for screen readers). */}
      {!compact && <span className="max-sm:hidden">{text}</span>}
    </button>
  );
}

export default BookmarkButton;
