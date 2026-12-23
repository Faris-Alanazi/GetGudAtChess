import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { positionKey } from '../core/openings';
import { COURSE_LINES, OLD_LESSONS, OPENINGS, lineById, openingById, openingOf } from './lines';
import { buildTree, myTurn, treeOf, type CourseNode } from './tree';
import type { CourseDraw } from './types';
import { nodesOf as boardsOf, playOut } from './walk';
import { worldGames } from './world';
import { answersOf, type WorldFile } from './worldFile';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SQUARE = /^[a-h][1-8]$/;
const okDraw = (d: CourseDraw) => SQUARE.test(d.from) && (d.to === undefined || (SQUARE.test(d.to) && d.to !== d.from));
const nodesOf = (root: CourseNode): CourseNode[] => [root, ...root.children.flatMap(nodesOf)];
/** What stands on a square of a position ('' for nothing). */
function pieceOn(fen: string, sq: string): string {
  const rows = fen.split(' ')[0].split('/');
  let file = 0;
  for (const ch of rows[8 - Number(sq[1])]) {
    const n = Number(ch);
    if (n) file += n;
    else {
      if (file === sq.charCodeAt(0) - 97) return ch;
      file++;
    }
  }
  return '';
}

describe('the openings', () => {
  it('start with the Caro-Kann and the Ponziani', () => {
    expect(OPENINGS.filter((o) => o.main).map((o) => [o.id, o.side])).toEqual([['caro-kann', 'black'], ['ponziani', 'white']]);
    expect(new Set(OPENINGS.map((o) => o.id)).size).toBe(OPENINGS.length);
    expect(openingById('vs-d4')).toBeUndefined();
    expect(openingById('london')).toBeUndefined();
  });

  it('every line belongs to its opening, with the same side, and starts with the moves that reach it', () => {
    for (const o of OPENINGS) {
      expect(o.lines.length, o.id).toBeGreaterThan(0);
      for (const l of o.lines) {
        expect(l.opening, l.id).toBe(o.id);
        expect(l.side, l.id).toBe(o.side);
        expect(l.moves.slice(0, o.reached.length).map((m) => m.san), l.id).toEqual(o.reached);
        expect(openingOf(l)).toBe(o);
      }
      expect(openingById(o.id)).toBe(o);
    }
  });

  it('line ids are unique; old lesson links lead to an opening, never to a line', () => {
    const ids = COURSE_LINES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [old, opening] of Object.entries(OLD_LESSONS)) {
      expect(lineById(old), old).toBeUndefined();
      expect(openingById(opening), old).toBeDefined();
    }
    // the lines of the openings that left lead nowhere now (the page says the opening is not in the course)
    for (const id of ['london-d5', 'london-g6', 'london-qb6', 'vs-d4-bf4', 'vs-d4-c4', 'caro-d4']) {
      expect(lineById(id), id).toBeUndefined();
      expect(OLD_LESSONS[id], id).toBeUndefined();
    }
  });

  it('every line is legal and written as chess.js writes it', () => {
    for (const o of OPENINGS) expect(() => buildTree(o.lines, o.side), o.id).not.toThrow();
  });

  /** The worldwide numbers of an opening, by position (written by scripts/course-tool.mjs check). */
  const worldOf = (id: string) => {
    const file = path.join(HERE, 'openings', `${id}.world.json`);
    return new Map(existsSync(file) ? answersOf(JSON.parse(readFileSync(file, 'utf8')) as WorldFile) : []);
  };
  it('has one move of the player in every position, and at most three replies of the other side (a fourth where one game in twenty goes on with each of them)', () => {
    for (const o of OPENINGS) {
      const tree = treeOf(o);
      const world = worldOf(o.id);
      const mineByPos = new Map<string, Set<string>>();
      for (const n of nodesOf(tree.root)) {
        if (myTurn(tree, n)) {
          expect(n.children.length, `${o.id} after ${n.path}`).toBeLessThanOrEqual(1);
          const key = positionKey(n.fen);
          const set = mineByPos.get(key) ?? new Set<string>();
          for (const c of n.children) set.add(c.san);
          mineByPos.set(key, set);
        } else {
          expect(n.children.length, `${o.id} after ${n.path}`).toBeLessThanOrEqual(4);
          if (n.children.length < 4) continue;
          const a = world.get(positionKey(n.fen))!;
          expect(a, `${o.id} after ${n.path}: four replies need the worldwide numbers`).toBeDefined();
          for (const c of n.children) expect((100 * worldGames(a, c)) / a.games, `${o.id} after ${n.path}: ${c.san}, in percent`).toBeGreaterThanOrEqual(5);
        }
      }
      // the same position reached by two move orders gets the same answer
      for (const [key, sans] of mineByPos) expect(sans.size, `${o.id} ${key}`).toBeLessThanOrEqual(1);
    }
  });

  it('every line ends with the player\'s own move', () => {
    for (const o of OPENINGS) {
      const tree = treeOf(o);
      for (const l of o.lines) expect(tree.leafOf.get(l.id)!.mine, l.id).toBe(true);
    }
  });

  it('no line is only the start of another one', () => {
    for (const o of OPENINGS) {
      const tree = treeOf(o);
      for (const l of o.lines) expect(tree.leafOf.get(l.id)!.children, l.id).toEqual([]);
    }
  });

  it('every move has a short idea: one or two sentences, no dashes', () => {
    for (const l of COURSE_LINES) {
      for (const m of l.moves) {
        const where = `${l.id} ${m.san}: ${m.idea}`;
        expect(m.idea.trim().length, where).toBeGreaterThanOrEqual(4);
        expect(m.idea.length, where).toBeLessThanOrEqual(90);
        expect(m.idea.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean).length, where).toBeLessThanOrEqual(2);
        expect(m.idea, where).not.toMatch(/\s[-\u2013\u2014]\s|[\u2013\u2014]/);
        expect(m.idea, where).toMatch(/[.!?]$/);
      }
    }
    for (const o of OPENINGS) expect(o.idea.length, o.id).toBeLessThanOrEqual(90);
  });

  it('draws at most two marks per move, in one colour, on real squares; an arrow starts on a piece', () => {
    for (const l of COURSE_LINES) {
      let fen = new Chess().fen();
      for (const m of l.moves) {
        const chess = new Chess(fen);
        chess.move(m.san);
        fen = chess.fen();
        expect((m.draw ?? []).length, `${l.id} ${m.san}`).toBeLessThanOrEqual(2);
        expect(new Set((m.draw ?? []).map((x) => x.tone)).size, `${l.id} ${m.san}: one colour`).toBeLessThanOrEqual(1);
        for (const d of m.draw ?? []) {
          expect(okDraw(d), `${l.id} ${m.san} ${JSON.stringify(d)}`).toBe(true);
          if (d.to) expect(pieceOn(fen, d.from), `${l.id} ${m.san} ${d.from}`).not.toBe('');
        }
      }
    }
  });

  it('a move answered "the same way" is the other side\'s, legal there, and not a branch of its own', () => {
    for (const o of OPENINGS) {
      const tree = treeOf(o);
      for (const n of nodesOf(tree.root)) {
        if (!n.also.length) continue;
        expect(n.mine, n.path).toBe(false);
        for (const a of n.also) {
          expect(() => new Chess(n.fenBefore).move(a), `${n.path} / ${a}`).not.toThrow();
          expect(n.parent!.children.some((c) => c.san === a), `${n.path} / ${a}`).toBe(false);
        }
      }
    }
  });

  it('uses everyday words, in every text of an opening', () => {
    const no = /captur|fianchett|\btemp[oi]\b|en prise|zugzwang|prophyla|kingside|queenside|!|[\u2013\u2014]|\s-\s/i;
    for (const o of OPENINGS) {
      const texts = [
        o.idea, o.why, o.careful, ...(o.plans ?? []).flatMap((p) => [p.title, p.text]),
        ...(o.traps ?? []).flatMap((t) => [t.title, t.text, ...t.moves.map((x) => x.idea)]), ...o.lines.flatMap((l) => l.moves.map((x) => x.idea)),
      ];
      for (const t of texts) expect(t, o.id).not.toMatch(no);
    }
  });

  it('has a plan in three ideas and one to three traps, each on a real position', () => {
    for (const o of OPENINGS) {
      expect(o.why, o.id).toBeTruthy();
      expect(o.why!.length, o.id).toBeLessThanOrEqual(200);
      expect(o.careful, `${o.id}: its weak side`).toBeTruthy();
      expect(o.careful!.length, o.id).toBeLessThanOrEqual(160);
      const card = new Chess();
      for (const san of o.picture ?? []) expect(card.move(san).san, `${o.id}, the card's picture: ${san}`).toBe(san);
      expect(o.plans?.length, `${o.id}: plans`).toBe(3);
      for (const p of o.plans!) {
        const chess = new Chess();
        for (const san of p.moves) expect(chess.move(san).san, `${o.id} / ${p.title}: ${san}`).toBe(san);
        expect(p.title.length, p.title).toBeLessThanOrEqual(48);
        expect(p.text.length, p.title).toBeLessThanOrEqual(180);
        expect(p.text, p.title).not.toMatch(/[\u2013\u2014]/);
        expect(p.draw.length, p.title).toBeGreaterThan(0);
        expect(p.draw.length, p.title).toBeLessThanOrEqual(4);
        for (const d of p.draw) {
          expect(okDraw(d), `${p.title} ${JSON.stringify(d)}`).toBe(true);
          if (d.to) expect(pieceOn(chess.fen(), d.from), `${p.title}: an arrow starts on a piece (${d.from})`).not.toBe('');
        }
      }
      expect(o.traps!.length, `${o.id}: traps`).toBeGreaterThan(0);
      expect(o.traps!.length, `${o.id}: traps`).toBeLessThanOrEqual(3);
      for (const t of o.traps!) {
        const chess = new Chess();
        for (const x of t.moves) {
          expect(chess.move(x.san).san, `${t.id}: ${x.san}`).toBe(x.san);
          expect(x.idea.trim().length, `${t.id}: ${x.san}`).toBeGreaterThanOrEqual(4);
          expect(x.idea.length, `${t.id}: ${x.san}`).toBeLessThanOrEqual(110);
          expect(x.idea, `${t.id}: ${x.san}`).not.toMatch(/[\u2013\u2014]/);
          for (const d of x.draw ?? []) {
            expect(okDraw(d), `${t.id} ${x.san}`).toBe(true);
            if (d.to) expect(pieceOn(chess.fen(), d.from), `${t.id} ${x.san}: ${d.from}`).not.toBe('');
          }
        }
        expect(t.mistake, t.id).toBeGreaterThan(o.reached.length - 1);
        expect(t.mistake, `${t.id}: something follows the mistake`).toBeLessThan(t.moves.length);
        // the side that goes wrong: them in his traps, him in theirs
        expect((t.mistake % 2 === 1) === (o.side === 'white'), t.id).toBe(t.whose === 'theirs');
      }
      expect(new Set(o.traps!.map((t) => t.id)).size, o.id).toBe(o.traps!.length);
    }
  });

  it('really goes on after another first move it says it answers: one more move and the board is one of its own', () => {
    for (const o of OPENINGS) {
      const his = o.side === 'white' ? 0 : 1;
      for (const san of o.alsoAgainst ?? []) {
        expect(san, `${o.id}: ${san} is the move it starts with`).not.toBe(o.reached[1 - his]);
        const sans = o.side === 'white' ? [o.reached[0], san, o.reached[2]] : [san, o.reached[1]];
        const chess = new Chess(playOut(sans).at(-1)!.fen);
        expect(chess.moves().some((m) => boardsOf(treeOf(o), playOut([...sans, m])).at(-1)), `${o.id} after ${sans.join(' ')}`).toBe(true);
      }
    }
  });

  it('asks for no move the engine has not checked (scripts/course-tool.mjs check writes <id>.checked.json)', () => {
    for (const o of OPENINGS) {
      const file = path.join(HERE, 'openings', `${o.id}.checked.json`);
      expect(existsSync(file), `${o.id}: run node scripts/course-tool.mjs check ${o.id}`).toBe(true);
      const moves = (JSON.parse(readFileSync(file, 'utf8')) as { moves: Record<string, number> }).moves;
      const check = (where: string, sans: string[], mistake?: number) => {
        const chess = new Chess();
        sans.forEach((san, i) => {
          const before = chess.fen();
          chess.move(san);
          if ((before.split(' ')[1] === 'w') !== (o.side === 'white') || i + 1 === mistake) return;
          expect(moves[`${before.split(' ').slice(0, 4).join(' ')} ${san}`], `${where}: ${san} (move ${i + 1}) was not checked`).toBeDefined();
        });
      };
      for (const l of o.lines) check(l.id, l.moves.map((m) => m.san));
      for (const p of o.plans ?? []) check(p.title, p.moves);
      for (const t of o.traps ?? []) check(t.id, t.moves.map((m) => m.san), t.whose === 'theirs' ? t.mistake : undefined);
    }
  });

  it('never gives the id of one of the first lines to other moves: his progress hangs on it', () => {
    const kept: Record<string, string> = {
      'caro-adv-nf3': 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4',
      'caro-adv-bb5': 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Bb5 e6',
      'caro-adv-c3': 'e4 c6 d4 d5 e5 c5 c3 Nc6 Nf3 cxd4 cxd4 Bg4',
      'caro-adv-nf3-cxd4': 'e4 c6 d4 d5 e5 c5 Nf3 cxd4 Qxd4 Nc6',
      'caro-classical-h4': 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
      'caro-classical-nf3': 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 Nf3 Nd7 Bd3 Bxd3 Qxd3 e6',
      'caro-exchange-bd3': 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4',
      'caro-panov': 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6',
      'caro-exchange-nc3': 'e4 c6 d4 d5 exd5 cxd5 Nc3 Nf6 Nf3 Bg4',
      'caro-nf3-d4': 'e4 c6 Nf3 d5 exd5 cxd5 d4 Nc6',
      'caro-nf3-nc3': 'e4 c6 Nf3 d5 exd5 cxd5 Nc3 Nc6 d4 a6',
      'caro-two-knights': 'e4 c6 Nf3 d5 Nc3 Bg4 h3 Bxf3 Qxf3 e6',
      'caro-bc4': 'e4 c6 Bc4 d5 exd5 cxd5 Bb3 Nf6',
      'ponziani-nd5-bb4': 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Nd5 cxd4 Bb4+ Bd2',
      'ponziani-nd5-d6': 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Nd5 cxd4 d6 Bb5',
      'ponziani-ne4': 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Ne4 Qe2 f5 exf6',
      'ponziani-dxc3': 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 dxc3 exf6',
      'ponziani-nxe4': 'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 Bd3 d5 Nxe5',
      'ponziani-bc5-bb4': 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5',
      'ponziani-bb6-nce7': 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb6 d5 Nce7 Nc3',
      'ponziani-bb6-na5': 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb6 d5 Na5 b4',
      'ponziani-d6-f5': 'e4 e5 Nf3 Nc6 c3 d6 d4 f5 exf5',
      'ponziani-d6-nf6': 'e4 e5 Nf3 Nc6 c3 d6 d4 Nf6 d5',
      'ponziani-d5-f6': 'e4 e5 Nf3 Nc6 c3 d5 Qa4 f6 d3',
      'ponziani-d5-bd7': 'e4 e5 Nf3 Nc6 c3 d5 Qa4 Bd7 exd5 Nd4 Qd1 Nxf3+ Qxf3',
      'ponziani-d5-dxe4': 'e4 e5 Nf3 Nc6 c3 d5 Qa4 dxe4 Nxe5',
    };
    /** The positions along a line of moves. */
    const along = (sans: string[]) => {
      const chess = new Chess();
      return sans.map((san) => (chess.move(san), positionKey(chess.fen())));
    };
    for (const [id, sans] of Object.entries(kept)) {
      const now = lineById(id);
      if (!now) continue; // a line may leave
      const [before, after] = [along(sans.split(' ')), along(now.moves.map((m) => m.san))];
      // it may grow, end earlier, or come by another move order; with other moves in it, it is another line
      expect(after.includes(before.at(-1)!) || before.includes(after.at(-1)!), `${id} is now ${now.moves.map((m) => m.san).join(' ')}`).toBe(true);
    }
  });
});
