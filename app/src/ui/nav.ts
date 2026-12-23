// The menu: seven items on one level, each a place of its own. Which
// one a page belongs to, and where the old addresses lead now: those from before the pages were grouped, and the practice
// pages that became sessions of the Train page. Bookmarks and old links keep working.
import { parseFocus } from '../rush/themes';
import { puzzlesLink } from './puzzles/address';
import { isDayLink } from './train/day/words';

export type NavId = 'play' | 'train' | 'coach' | 'games' | 'board' | 'progress' | 'settings';

/** The menu in its order. `phone`: also in the bottom bar of a small screen, which has room for five. */
export const NAV: { id: NavId; to: string; label: string; phone?: boolean }[] = [
  { id: 'play', to: '/play', label: 'Play', phone: true },
  { id: 'train', to: '/', label: 'Train', phone: true },
  { id: 'coach', to: '/coach', label: 'Coach', phone: true },
  { id: 'games', to: '/games', label: 'My games', phone: true },
  { id: 'board', to: '/board', label: 'Analysis board' },
  { id: 'progress', to: '/progress', label: 'Progress', phone: true },
  { id: 'settings', to: '/settings', label: 'Settings' },
];

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** Which of the menu items a page belongs to; null for an unknown address. A part of the day's training is Train, also when it stands on a game's page. */
export function navOf(pathname: string, search = ''): NavId | null {
  if (under(pathname, '/games') && isDayLink(search)) return 'train';
  if (pathname === '/play') return 'play';
  if (pathname === '/' || pathname === '/welcome' || pathname.startsWith('/train/')) return 'train';
  if (pathname === '/coach') return 'coach';
  if (under(pathname, '/games') || pathname === '/analyse') return 'games';
  if (pathname === '/board') return 'board';
  if (under(pathname, '/progress')) return 'progress';
  if (pathname === '/settings') return 'settings';
  return null;
}

/** The main pages: on a small screen they show the logo, the name and the way to Settings on top (the side menu, which has them, is hidden there). */
export function showsBrand(pathname: string): boolean {
  return ['/', '/coach', '/games', '/progress', '/settings'].includes(pathname);
}

/** My mistakes, of the kind an old link named (a weak spot, or an even older broad cause). */
const oldMistakes = (q: URLSearchParams): string => puzzlesLink({ mode: 'mistakes', aims: parseFocus(q.get('spot') ?? q.get('cause')) ?? [] });

/** The new address (path plus query) of an old one, or null when the address is not an old one. */
export function oldAddress(pathname: string, search: string): string | null {
  const q = search && search !== '?' ? search : '';
  const had = new URLSearchParams(q);
  if (pathname === '/train/mistakes') return oldMistakes(had);
  if (pathname === '/train/vision') return puzzlesLink({ mode: 'look' });
  if (pathname === '/simple' || pathname === '/plan') return `/${q}`;
  if (pathname === '/simple/rush') return puzzlesLink({ mode: 'rush', aims: parseFocus(had.get('focus')) ?? [] });
  if (pathname === '/simple/openings') return `/train/openings${q}`;
  const lesson = /^\/simple\/openings\/([^/]+)$/.exec(pathname);
  if (lesson) return `/train/openings/${lesson[1]}${q}`;
  if (pathname === '/train') {
    const tab = had.get('tab');
    if (tab === 'vision' || tab === 'checks') return puzzlesLink({ mode: 'look' });
    return had.has('spot') || had.has('cause') ? oldMistakes(had) : '/';
  }
  if (pathname === '/bookmarks') return '/games?tab=bookmarks';
  if (pathname === '/evaluation') return `/progress${q}`;
  // old addresses of the week pages: the month view replaced them
  if (/^\/(evaluation|progress)\/week\/[^/]+$/.test(pathname)) return '/progress?tab=months';
  return null;
}
