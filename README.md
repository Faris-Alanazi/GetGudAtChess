<p align="center"><img src="assets/readme/hero.png" alt="GetGudAtChess: a chess trainer that learns from your own games, with a coach you can talk to"></p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Version 1.1.0" src="https://img.shields.io/badge/version-1.1.0-F5B82E"></a>
  <a href="LICENSE"><img alt="Licence: PolyForm Noncommercial 1.0.0" src="https://img.shields.io/badge/licence-PolyForm%20Noncommercial%201.0.0-blue"></a>
  <img alt="Free for personal use" src="https://img.shields.io/badge/free-for%20personal%20use-2ea44f">
  <img alt="Runs on your own computer" src="https://img.shields.io/badge/runs-on%20your%20computer-2ea44f">
  <img alt="Engine: Stockfish 19" src="https://img.shields.io/badge/engine-Stockfish%2019-6f42c1">
</p>

<p align="center"><b>The chess trainer that learns from your own games.</b><br>
It reads your chess.com games, shows you why you lose, and trains you on exactly that, 30 minutes a day.<br>
A coach goes through your games with you, and you can talk back.</p>

<p align="center">No account. No subscription. Everything runs on your own computer, and your games stay there.</p>

<p align="center"><sub>The player in the pictures is made up.</sub></p>

---

## A coach who knows your games

<p align="center"><img src="assets/readme/feature-coach.png" alt="A lesson with the coach: the game on the board, the coach's question beside it, and a box to answer in your own words"></p>

- **Goes through a game with you.** The coach picks the moments that decided it, three at most, asks what you had in mind, and lets you find the better move on the board.
- **Listens, hands-free if you like.** Pick an answer, or type your own words. Or press the microphone once and just talk: pause as long as you want to think, and say *send* when you are done. The coach answers aloud, then listens again.
- **Sits beside you while you play.** There is no clock. The coach stops you at a mistake and tells you why, and you take the move back.
- **Is there beside every board,** and on a page of its own. *Why is this move bad? What should I work on? How do I reach my goal?*
- **Remembers.** Your ratings and goals, your weak spots, your training and your openings, and what the two of you talked about last time.
- **Has the manner you like:** gentle, straight, or *roast me*.
- **Works without AI.** The engine and the coach's own rules do it all, for free. With your own Claude key the coach understands anything you say, and the app checks the moves and numbers in every answer before you read it.

## 30 minutes a day, built from your own mistakes

<p align="center"><img src="assets/readme/feature-training.png" alt="Train: today's 30 minutes with one Start button, and the eight trainings to pick from"></p>

One button starts the day: five minutes with the coach, mixed questions, your openings, a won position to win, and a puzzle rush to finish. Stop when you like and go on later. Or pick one yourself:

| Training | What you do |
| --- | --- |
| **My mistakes** | Find the right move where you went wrong. A position comes back until you know it. |
| **Puzzles** | More than 51,000, chosen for your level and your weak spots. |
| **Safe or not?** | Moves from your own games. Say which ones give something away, before you see it. |
| **Board vision** | See what every move changes: what it attacks and what it leaves behind. |
| **Win it** | Your own won games that got away. Play on from there and win them this time. The basic checkmates are here too. |
| **Openings** | Twelve openings, each with *Learn*, *Practice* and its traps. |
| **Puzzle rush** | 3 minutes, 5 minutes or no clock, about everything or only forks, pins or what you choose. |
| **Notation** | Squares and moves by their names. It finds the squares you miss or answer slowly and trains those. |

**The openings.** For White: the Ponziani, the Vienna, the Alapin, the French Advance, the Caro-Kann Advance and a way to meet the Scandinavian. For Black: the Caro-Kann, the Sicilian, the French, the Slav, the King's Indian and the Two Knights. Every line was checked with the engine, and the replies you train against are the ones people really play.

## Analysis that tells you why

<p align="center"><img src="assets/readme/feature-analysis.png" alt="A game review: the board with the best move as an arrow, the score bar, the moves with their marks and Why? in plain words"></p>

- **Every game is reviewed** by Stockfish 19 on your computer: a mark on each move, from Brilliant to Blunder, and an accuracy for both players.
- **Why?** says in plain words what was wrong with a move and what the best one does, and shows it on the board.
- **Before every move, three questions.** *Threat?* What can they do to me? *Chance?* What can I do to them? *Better?* Is there a better move? Then *Safe?*, before you let go of the piece. Every board trains them.
- **Worldwide:** how often each move is played, out of millions of games on Lichess.
- **An analysis board** with the engine's lines, side lines, bookmarks, and a full-screen button on every board.

## See yourself improve

<p align="center"><img src="assets/readme/feature-progress.png" alt="Progress: the rating with its forecast, the goals for rapid, blitz and bullet, and why games are lost"></p>

- **Why you lose:** won games that got away, one big mistake, many small ones, or the clock. With the games behind every number.
- **A goal for each mode:** rapid, blitz and bullet, with a forecast of where you are heading and what it takes to get there.
- **This week:** what went better, what went worse, and one mission for your next games.
- **Month by month:** rating, accuracy, weak spots and openings, side by side.
- **Not sure what it means?** One button, and the coach explains your evaluation.

## Play

- **Against the bot,** at eight levels. The app works out from your own games which level plays like the people you meet.
- **With or without the coach** beside you.
- **Nothing is lost.** Every game is saved after every move, so you can close the page and go on another day.

---

## Start it

**You need** [Node.js](https://nodejs.org) 20.19 or newer (on version 22: 22.12 or newer), and a chess.com name. Only your public games are read: no password, no login.

1. **Get it:** press the green **Code** button at the top of this page, then **Download ZIP**, and unzip it. Or take it from [Releases](../../releases).
2. **Start it:** on Windows, double-click `Start GetGudAtChess.bat`. On a Mac or Linux, run `bash start.sh` in the folder.
3. **The first start** installs the libraries, which takes a few minutes. Then the app opens in your browser, at `http://localhost:5173`. Keep the black window open while you use it.
4. **Type your chess.com name,** choose how many games the engine looks at first (50 are enough to begin), and set a goal if you like. You can train while it works.

<details>
<summary>Or start it by hand</summary>

```bash
cd app
npm install
npm run dev
```

</details>

## What needs a key, and what does not

Everything works without a key, apart from the three things below. Paste a key in **Settings → Keys**. It is saved only on your computer, in `app/.env.local`.

| What | Key | Cost | Where to get it |
| --- | --- | --- | --- |
| How often a move is played worldwide | Lichess | free | [Make a token on Lichess](https://lichess.org/account/oauth/token/create): tick nothing and press *Create*. |
| A coach who understands anything you say | Claude | you pay for what you use: about 4 cents an answer | [How to get a Claude API key](https://platform.claude.com/docs/en/get-api-key) |
| Talking to the coach hands-free with the microphone, and better voices | ElevenLabs | you pay for what you use | [elevenlabs.io](https://elevenlabs.io) |

In Settings you choose the Claude model, how long it thinks before it answers (the *effort*), and the most the coach may spend in a day. The app starts with the best balance in our tests, Claude Opus 5.6 at *Low*: it begins to answer after about 4 seconds. Every other choice says there what to expect. (Claude Opus 5.6 does not work in an account with a zero-data-retention agreement. A normal account is fine.)

## Your data

- **It stays with you.** Your games, your training and your talks with the coach are files on your computer, in `app/local-data`. There is no server of ours.
- **Daily copies.** The app makes a copy of everything once a day, in `app/local-backups`. You can also save a copy yourself, go back to an older one, or delete everything, in Settings.
- **What the app asks for:** your public games from chess.com, and the worldwide numbers from Lichess (only the position is sent).
- **What the coach sends, only with a Claude key:** what you say, the position or game you talk about, and a summary of your play (your chess.com name, ratings, goals, weak spots, training and the coach's notes) go to Anthropic. With the microphone on, your voice goes from your browser straight to ElevenLabs, only while you talk. With an ElevenLabs voice, the coach's words go there too. Your computer's own voice sends nothing.

## What is next

More openings, a bot that makes the mistakes real people make, and a version for the phone. Ideas are welcome: [open an issue](../../issues) and tell us what would help you most.

Every version is listed in [CHANGELOG.md](CHANGELOG.md).

## Help out

Found a mistake, or have an idea? [Open an issue](../../issues). Want to change something? Fork the project, make your change, run the tests and open a pull request:

```bash
cd app
npm test            # all the tests
npm run typecheck   # the type check
npm run build       # a full build
```

| Folder | What is in it |
| --- | --- |
| `app/src` | the app (React and TypeScript) |
| `app/server` | the small helpers on your computer: saving files, the coach, the engine, the worldwide numbers |
| `app/coach` | the coach's handbook |
| `app/scripts` | the course checker, and audits that check the app's own answers against the engine |

**Before you send a change, please read this.** By sending a change (a pull request, a patch, or code or text in an issue), you confirm that you have the right to send it, and you agree that the author of GetGudAtChess may use, change and share it under any licence, including commercial ones. This keeps the project free for personal use while letting the author give businesses permission when they ask.

## Licence

GetGudAtChess is **free for personal use, and its code is open to read**. The licence is the **PolyForm Noncommercial License 1.0.0**; the full text is in [LICENSE](LICENSE). In plain words:

- **Free for people.** Use it, change it and share it for anything that is not business: your own chess, study, a hobby or research. Schools, charities, public research bodies and government bodies may use it too.
- **Share the licence with it.** Anyone who gets a copy from you must also get the licence and the `Required Notice` line at its top.
- **Business use: ask first.** Any use by a business, or to earn money, needs the author's permission. [Open an issue](../../issues), or reach the author through the GitHub profile [Faris-Alanazi](https://github.com/Faris-Alanazi).
- **No promises.** The app comes as it is, with no warranty.
- **The name and the logo are not part of the licence.** Copies you share must use another name and another logo. See [TRADEMARKS.md](TRADEMARKS.md).
- **Stockfish is a separate program** with its own licence, the GNU GPL version 3. The app runs it beside itself. Its source: [Stockfish](https://github.com/official-stockfish/Stockfish) and [Stockfish.js](https://github.com/nmrugg/stockfish.js), the build of it that the app uses.
- **Other parts made by others** keep their own licences: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Thanks

To [Stockfish](https://stockfishchess.org) and [Stockfish.js](https://github.com/nmrugg/stockfish.js), to [Lichess](https://lichess.org) for the puzzle database, the opening names and the opening explorer, to [chess.js](https://github.com/jhlywa/chess.js), and to Colin M.L. Burnett (Cburnett), who drew the chess pieces and shared them on [Wikimedia Commons](https://commons.wikimedia.org).

If GetGudAtChess helps you, a star on this page helps others find it.
