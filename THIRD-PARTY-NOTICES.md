# Third-party notices

GetGudAtChess itself is licensed under the PolyForm Noncommercial License 1.0.0 (see `LICENSE`). It builds on the projects below. Each one keeps its own licence; the PolyForm licence does not change or cover them.

## Libraries (installed by `npm install` into `app/node_modules`)

| Name | What the app uses it for | Licence | Where it comes from |
| --- | --- | --- | --- |
| @anthropic-ai/sdk | talking to Claude, when the coach may use it | Apache-2.0 | npm; github:anthropics/anthropic-sdk-typescript |
| chess.js | chess rules and legal moves | BSD-2-Clause | npm; https://github.com/jhlywa/chess.js |
| lucide-react | icons | ISC | npm; https://github.com/lucide-icons/lucide |
| react | the screens | MIT | npm; https://github.com/react/react |
| react-dom | the screens in the browser | MIT | npm; https://github.com/react/react |
| react-router-dom | moving between pages | MIT | npm; https://github.com/remix-run/react-router |
| stockfish | the chess engine used by the local server for its checks (a separate program, see below) | GPL-3.0 | npm; https://github.com/nmrugg/stockfish.js |
| zustand | keeping the app's state | MIT | npm; https://github.com/pmndrs/zustand |
| @tailwindcss/vite | styling (developer tool) | MIT | npm; https://github.com/tailwindlabs/tailwindcss |
| tailwindcss | styling (developer tool) | MIT | npm; https://github.com/tailwindlabs/tailwindcss |
| @types/node | type descriptions (developer tool) | MIT | npm; https://github.com/DefinitelyTyped/DefinitelyTyped |
| @types/react | type descriptions (developer tool) | MIT | npm; https://github.com/DefinitelyTyped/DefinitelyTyped |
| @types/react-dom | type descriptions (developer tool) | MIT | npm; https://github.com/DefinitelyTyped/DefinitelyTyped |
| @vitejs/plugin-react | React support for Vite (developer tool) | MIT | npm; https://github.com/vitejs/vite-plugin-react |
| typescript | checking the code (developer tool) | Apache-2.0 | npm; https://github.com/microsoft/TypeScript |
| vite | runs the app on your computer | MIT | npm; https://github.com/vitejs/vite |
| vitest | tests (developer tool) | MIT | npm; https://github.com/vitest-dev/vitest |

Each licence above is the `license` field of the package's own `package.json`.

## Files included in this project

| Name | What the app uses it for | Licence | Where it comes from |
| --- | --- | --- | --- |
| Stockfish.js 19 (`app/public/engine`) | checks every game and position on your computer | GPL-3.0 (stated in the file's header; the licence text is in `app/public/engine/COPYING.txt`); a separate program, see below | https://github.com/nmrugg/stockfish.js, based on Stockfish by T. Romstad, M. Costalba, J. Kiiski, G. Linscott and other contributors (https://github.com/official-stockfish/Stockfish); network by Chris Bao (sscg13) |
| Puzzle pack (`app/public/puzzles/pack.json`) | puzzles and puzzle rush | CC0 1.0 Universal (public domain) | a selection from the Lichess puzzle database (`lichess_db_puzzle.csv`, https://database.lichess.org/#puzzles) |
| Opening names (`app/openings-src`, `app/public/openings`) | names opening moves in your games | CC0 1.0 Universal (public domain) | https://github.com/lichess-org/chess-openings, files unchanged |
| Worldwide move numbers (`app/src/course/openings/*.world.json`) | how often each reply is played, beside the openings | counts of games played on Lichess, which publishes its games under CC0 1.0 Universal (public domain) | the opening explorer of Lichess (https://lichess.org/api), asked in December 2026 |
| Chess pieces, the "Cburnett" set (inside `app/src/ui/board/pieces.css`) | the pieces on the board | 3-clause BSD licence (full text below) | drawn by Colin M.L. Burnett (Cburnett), Wikimedia Commons: the 12 files `Chess_klt45.svg` to `Chess_pdt45.svg` (https://commons.wikimedia.org/wiki/File:Chess_klt45.svg and the others like it); changed: the cross is removed from the king and the bishop |

## Stockfish: a separate program

Stockfish is a separate chess engine program with its own licence, the GNU General Public License, version 3 (GPL-3.0). The app runs it beside itself and talks to it; GetGudAtChess's own licence does not cover it, and you have every right the GPL-3.0 gives you for Stockfish.

- **Stockfish.js 19** (`app/public/engine`) is included in this project. Its source: https://github.com/nmrugg/stockfish.js, built from Stockfish, https://github.com/official-stockfish/Stockfish. The licence text is in `app/public/engine/COPYING.txt`.
- **The `stockfish` npm package** is not included: `npm install` fetches it from npm, and the local server uses it for its engine checks. Its source is the same Stockfish.js project.

## The chess pieces: the 3-clause BSD licence

The pieces are the "Cburnett" set by Colin M.L. Burnett (Cburnett), Wikimedia Commons. On Commons the author offers them under several licences and lets you pick one; GetGudAtChess uses them under this one:

```text
Copyright (c) Colin M.L. Burnett (Cburnett)

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```
