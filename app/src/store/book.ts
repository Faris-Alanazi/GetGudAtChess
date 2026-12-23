// Loads the list of known openings once (public/openings/book.json, built from the Lichess openings list).
import { useEffect, useState } from 'react';
import type { Book } from '../core/openings';

let loading: Promise<Book | null> | null = null;

/** The book, or null when the file is not there. */
export function loadBook(): Promise<Book | null> {
  loading ??= fetch('/openings/book.json')
    .then(async (r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? ((await r.json()) as Book) : null))
    .then((b) => (b && b.positions && Array.isArray(b.names) ? b : null))
    .catch(() => null);
  return loading;
}

/** The book for a component: null until it has loaded (or when it is missing). */
export function useBook(): Book | null {
  const [book, setBook] = useState<Book | null>(null);
  useEffect(() => {
    let on = true;
    void loadBook().then((b) => on && setBook(b));
    return () => {
      on = false;
    };
  }, []);
  return book;
}
