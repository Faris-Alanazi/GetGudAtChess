// The list of known openings for the coach: the same file the browser loads (public/openings/book.json,
// src/store/book.ts), read once from the app folder. Book moves are then counted as the Progress page counts them.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Book } from '../../src/core/openings';
import { getAppRoot } from './env';

let cache: { file: string; mtime: number; book: Book | null } | null = null;

/** The book, or null when the file is missing or not a book. */
export function serverBook(): Book | null {
  const file = path.join(getAppRoot(), 'public', 'openings', 'book.json');
  let mtime = 0;
  try {
    mtime = statSync(file).mtimeMs;
  } catch {
    return null;
  }
  if (cache && cache.file === file && cache.mtime === mtime) return cache.book;
  let book: Book | null = null;
  try {
    const b = JSON.parse(readFileSync(file, 'utf8')) as Book;
    book = b && b.positions && Array.isArray(b.names) ? b : null;
  } catch {
    book = null;
  }
  cache = { file, mtime, book };
  return book;
}
