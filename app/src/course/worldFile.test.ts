import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { knownWorld, seedWorld } from '../explorer/useWorld';
import { OPENINGS } from './lines';
import { treeOf, type CourseNode } from './tree';
import { answersOf, scoreOf, shipAllWorlds, shipWorld, worldFirst, type WorldFile } from './worldFile';
import type { OpeningDef } from './types';

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'openings');
const KEY = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';
const FILE: WorldFile = { [KEY]: { games: 1000, moves: [['Nc6', 'b8c6', 300, 40, 260], ['d6', 'd7d6', 200, 20, 100]] } };

describe('the worldwide numbers that come with the app', () => {
  it('reads a file as the answers Lichess would give', () => {
    const [[key, a]] = answersOf(FILE);
    expect(key).toBe(KEY);
    expect(a.status).toBe('ok');
    expect(a.games).toBe(1000); // also the games of moves past the list
    expect(a.moves.map((m) => [m.san, m.uci, m.games])).toEqual([['Nc6', 'b8c6', 600], ['d6', 'd7d6', 320]]);
    expect([a.white, a.draws, a.black]).toEqual([500, 60, 360]);
  });

  it('says how well a side does: wins, and draws as half', () => {
    const a = answersOf(FILE)[0][1];
    expect(scoreOf(a, 'white')).toBeCloseTo((500 + 30) / 920);
    expect(scoreOf(a, 'black')).toBeCloseTo((360 + 30) / 920);
    expect(scoreOf({ ...a, white: 0, draws: 0, black: 0 }, 'white')).toBeNull();
  });

  it('puts the replies most played worldwide first; without numbers they stay as they are', () => {
    const kid = (san: string, uci: string) => ({ san, uci, also: [] });
    const at = (fen: string) => ({ fen, children: [kid('d6', 'd7d6'), kid('Nc6', 'b8c6')] }) as unknown as CourseNode;
    const fen = `${KEY.replace('5N2', '2N5')} 1 2`;
    expect(worldFirst(at(fen)).map((n) => n.san)).toEqual(['d6', 'Nc6']);
    seedWorld([[fen.split(' ').slice(0, 4).join(' '), answersOf(FILE)[0][1]]]);
    expect(worldFirst(at(fen)).map((n) => n.san)).toEqual(['Nc6', 'd6']);
  });

  // every opening that has its file: the course's own positions are known without asking anyone
  const shipped = new Set(readdirSync(HERE).filter((f) => f.endsWith('.world.json')).map((f) => f.replace('.world.json', '')));
  it.each(OPENINGS.filter((o) => shipped.has(o.id)).map((o) => [o.id, o] as [string, OpeningDef]))('%s: its numbers show at once', async (id, o) => {
    await shipWorld(o.id);
    const tree = treeOf(o);
    const reached = tree.byPath.get(o.reached.join(' '))!;
    const a = knownWorld(reached.fen);
    expect(a?.status, id).toBe('ok');
    expect(a!.games, id).toBeGreaterThan(0);
    expect(a!.moves.length, id).toBeGreaterThan(0);
  });

  it('all of them together, for the list on any board', async () => {
    await shipAllWorlds();
    for (const o of OPENINGS.filter((x) => shipped.has(x.id))) {
      expect(knownWorld(treeOf(o).byPath.get(o.reached.join(' '))!.fen)?.games, o.id).toBeGreaterThan(0);
    }
  });

  it('an opening without a file yet is no error: Lichess is asked as before', async () => {
    await expect(shipWorld('no-such-opening' as OpeningDef['id'])).resolves.toBeUndefined();
  });
});
