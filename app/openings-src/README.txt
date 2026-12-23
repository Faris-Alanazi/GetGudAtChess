The list of known chess openings
================================

a.tsv, b.tsv, c.tsv, d.tsv and e.tsv are the Lichess openings list: 3,865 named openings,
each with its code, its name and its moves.

Source:  https://github.com/lichess-org/chess-openings
Licence: CC0 1.0 Universal (public domain), as stated in that project's COPYING.txt.
Fetched: 21 November 2026. The files are unchanged.

The app does not read these files directly. Running

    node scripts/build-openings.mjs

from the app folder turns them into public/openings/book.json: every position on the way
to a named opening (7,982 positions), and the name of each opening. The game review uses
that file to mark opening moves as "Book" and to show the opening's name.
