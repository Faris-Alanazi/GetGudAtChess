import { describe, expect, it } from 'vitest';
import { NAV, navOf, oldAddress, showsBrand } from './nav';

describe('the menu', () => {
  it('has seven places on one level; the four trainings are on the Train page only', () => {
    expect(NAV.map((n) => n.label)).toEqual(['Play', 'Train', 'Coach', 'My games', 'Analysis board', 'Progress', 'Settings']);
  });
  it('lights the item its own page belongs to', () => {
    for (const n of NAV) expect(navOf(n.to), n.label).toBe(n.id);
  });
  it('a small screen has room for five; the other two are reached from the pages there', () => {
    expect(NAV.filter((n) => n.phone).map((n) => n.id)).toEqual(['play', 'train', 'coach', 'games', 'progress']);
  });
});

describe('showsBrand: the main pages show the logo and the name on a small screen', () => {
  it('true for the main pages without a board', () => {
    expect(showsBrand('/')).toBe(true);
    expect(showsBrand('/coach')).toBe(true);
    expect(showsBrand('/games')).toBe(true);
    expect(showsBrand('/progress')).toBe(true);
    expect(showsBrand('/settings')).toBe(true);
  });

  it('false for every other page', () => {
    expect(showsBrand('/welcome')).toBe(false);
    expect(showsBrand('/games/abc')).toBe(false);
    expect(showsBrand('/train/puzzles')).toBe(false);
    expect(showsBrand('/progress/week/2026-W51')).toBe(false);
    expect(showsBrand('/play')).toBe(false);
  });
});

describe('navOf: which of the menu items a page belongs to', () => {
  it('Play: its own item, no longer inside Train', () => {
    expect(navOf('/play')).toBe('play');
    expect(navOf('/playx')).toBeNull();
  });

  it('Train', () => {
    expect(navOf('/')).toBe('train');
    expect(navOf('/welcome')).toBe('train');
    expect(navOf('/train/puzzles')).toBe('train');
    expect(navOf('/train/rush')).toBe('train');
    expect(navOf('/train/win')).toBe('train');
    expect(navOf('/train/openings')).toBe('train');
    expect(navOf('/train/openings/w-1')).toBe('train');
  });

  it('My games', () => {
    expect(navOf('/games')).toBe('games');
    expect(navOf('/games/abc')).toBe('games');
    expect(navOf('/analyse')).toBe('games');
  });

  it('a lesson that is part of the day belongs to Train, though it stands on the page of a game', () => {
    expect(navOf('/games/abc', '?view=lesson&day=1')).toBe('train');
    expect(navOf('/games/abc', '?view=lesson')).toBe('games');
  });

  it('Coach and the analysis board: places of their own', () => {
    expect(navOf('/coach')).toBe('coach');
    expect(navOf('/coachx')).toBeNull();
    expect(navOf('/board')).toBe('board');
  });

  it('Progress', () => {
    expect(navOf('/progress')).toBe('progress');
    expect(navOf('/progress/week/2026-W51')).toBe('progress');
  });

  it('Settings', () => {
    expect(navOf('/settings')).toBe('settings');
  });

  it('nothing for an unknown address', () => {
    expect(navOf('/nope')).toBeNull();
    expect(navOf('/simple')).toBeNull();
    expect(navOf('/gamesx')).toBeNull();
    expect(navOf('/progressive')).toBeNull();
    expect(navOf('/settings/x')).toBeNull();
  });
});

describe('oldAddress: the new address of an old one', () => {
  it('/simple goes to /', () => {
    expect(oldAddress('/simple', '')).toBe('/');
  });
  it('/plan goes to /', () => {
    expect(oldAddress('/plan', '')).toBe('/');
  });
  it('the oldest address of Puzzle rush goes to its page, with what it was aimed at; no clock runs because of it', () => {
    expect(oldAddress('/simple/rush', '')).toBe('/train/rush');
    expect(oldAddress('/simple/rush', '?focus=hung_piece')).toBe('/train/rush?aim=hung_piece');
    expect(oldAddress('/simple/rush', '?focus=nonsense&start=1')).toBe('/train/rush');
  });
  it('My mistakes begins its ten, of the kind the link names (a weak spot, or an old broad cause)', () => {
    expect(oldAddress('/train/mistakes', '')).toBe('/train/puzzles?mode=mistakes&start=1');
    expect(oldAddress('/train/mistakes', '?spot=chance.fork')).toBe('/train/puzzles?mode=mistakes&aim=chance.fork&start=1');
    expect(oldAddress('/train/mistakes', '?cause=missed_shot')).toBe('/train/puzzles?mode=mistakes&aim=missed_shot&start=1');
  });
  it('Board vision begins its moves', () => {
    expect(oldAddress('/train/vision', '')).toBe('/train/puzzles?mode=look&start=1');
    expect(oldAddress('/train/vision', '?x=1')).toBe('/train/puzzles?mode=look&start=1');
  });
  it('/simple/openings goes to /train/openings', () => {
    expect(oldAddress('/simple/openings', '')).toBe('/train/openings');
  });
  it('/simple/openings/<id> goes to /train/openings/<id>', () => {
    expect(oldAddress('/simple/openings/w-3', '')).toBe('/train/openings/w-3');
  });
  it('/train is the Train page; what its old tabs named begins', () => {
    expect(oldAddress('/train', '')).toBe('/');
    expect(oldAddress('/train', '?x=1')).toBe('/');
    expect(oldAddress('/train', '?cause=missed_shot')).toBe('/train/puzzles?mode=mistakes&aim=missed_shot&start=1');
    expect(oldAddress('/train', '?tab=vision')).toBe('/train/puzzles?mode=look&start=1');
    expect(oldAddress('/train', '?tab=checks&x=1')).toBe('/train/puzzles?mode=look&start=1');
  });
  it('/bookmarks goes to the Bookmarks tab of My games', () => {
    expect(oldAddress('/bookmarks', '')).toBe('/games?tab=bookmarks');
  });
  it('/evaluation goes to /progress, query kept', () => {
    expect(oldAddress('/evaluation', '')).toBe('/progress');
    expect(oldAddress('/evaluation', '?tab=weeks')).toBe('/progress?tab=weeks');
  });
  it('a week page (old or new address) goes to the month view of Progress: the week pages are gone', () => {
    expect(oldAddress('/evaluation/week/2026-W51', '?speed=blitz')).toBe('/progress?tab=months');
    expect(oldAddress('/progress/week/2026-W51', '')).toBe('/progress?tab=months');
    expect(oldAddress('/progress/week', '')).toBeNull();
  });
  it('nothing for an address that is not an old one', () => {
    expect(oldAddress('/games', '')).toBeNull();
    expect(oldAddress('/nope', '')).toBeNull();
    expect(oldAddress('/simplex', '')).toBeNull();
    expect(oldAddress('/train/puzzles', '')).toBeNull();
    expect(oldAddress('/train/rush', '?focus=chance.fork')).toBeNull();
    expect(oldAddress('/train/rushx', '')).toBeNull();
  });
});
