// The list of known openings, once it is settled. Numbers counted before it is there change a moment later (book moves are
// no slips), and everything would be counted twice.
import { useEffect, useState } from 'react';
import type { Book } from '../../core/openings';
import { loadBook } from '../../store/book';

/** Undefined while it is still read; null when there is none. */
export function useReadBook(): Book | null | undefined {
  const [book, setBook] = useState<Book | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    void loadBook().then((b) => { if (on) setBook(b); });
    return () => { on = false; };
  }, []);
  return book;
}
