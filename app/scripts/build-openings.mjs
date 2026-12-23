// Builds public/openings/book.json from the Lichess openings list in openings-src/ (a.tsv ... e.tsv).
// Run from the app folder:  node scripts/build-openings.mjs
//
// For every named opening it plays the moves and remembers each position on the way. The last position
// of a line carries the opening's name; the positions before it are known theory without a name of their own.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { fingerprint, positionKey } from '../src/core/openings.ts';

const src = new URL('../openings-src/', import.meta.url);
const outDir = new URL('../public/openings/', import.meta.url);

const names = [];
const positions = {};
let lines = 0;
let skipped = 0;

for (const volume of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(new URL(`${volume}.tsv`, src), 'utf8').split(/\r?\n/).slice(1).filter((l) => l.trim());
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const sans = pgn.replace(/\d+\.+/g, ' ').trim().split(/\s+/);
    const chess = new Chess();
    let key = '';
    try {
      for (const san of sans) {
        chess.move(san);
        key = fingerprint(positionKey(chess.fen()));
        if (!(key in positions)) positions[key] = -1;
      }
    } catch {
      skipped++;
      continue;
    }
    lines++;
    // The first line that ends in a position names it.
    if (key && positions[key] === -1) {
      names.push([eco, name]);
      positions[key] = names.length - 1;
    }
  }
}

mkdirSync(outDir, { recursive: true });
const book = {
  source: 'https://github.com/lichess-org/chess-openings (CC0 1.0, public domain)',
  names,
  positions,
};
writeFileSync(new URL('book.json', outDir), JSON.stringify(book));
console.log(`openings read: ${lines} (skipped ${skipped}), named positions: ${names.length}, known positions: ${Object.keys(positions).length}`);
