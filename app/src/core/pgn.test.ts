import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chesscomGameToRecord, makeAppPgn, openingFromEcoUrl, parseGame, parseTimeControl } from './pgn';

// A chess.com download kept next to the app (data/chesscom) is optional: the last test runs only when it is there.
const ARCHIVES = fileURLToPath(new URL('../../../data/chesscom/archives', import.meta.url));
const PROFILE = fileURLToPath(new URL('../../../data/chesscom/profile.json', import.meta.url));
const SAMPLE = `[Event "Live Chess"]
[White "SomePlayer"]
[Black "Someone"]
[Result "1-0"]
[TimeControl "180+2"]
[ECO "C25"]
[ECOUrl "https://www.chess.com/openings/Vienna-Game-Max-Lange-Defense-3.Bc4"]

1. e4 {[%clk 0:03:01.5]} 1... e5 {[%clk 0:03:00]} 2. Nc3 {[%clk 0:02:59]} 2... Nc6 {[%clk 1:00:01.2]} 1-0`;

describe('pgn', () => {
  it('parseTimeControl', () => {
    expect(parseTimeControl('180+2')).toEqual({ baseSeconds: 180, incrementSeconds: 2 });
    expect(parseTimeControl('600')).toEqual({ baseSeconds: 600, incrementSeconds: 0 });
    expect(parseTimeControl('1/259200')).toEqual({ baseSeconds: 259200, incrementSeconds: 0 });
  });

  it('reads clocks in seconds', () => {
    const g = parseGame(SAMPLE);
    expect(g.moves.map((m) => m.clock)).toEqual([181.5, 180, 179, 3601.2]);
    expect(g.moves[0]).toMatchObject({ ply: 1, moveNumber: 1, color: 'white', san: 'e4', uci: 'e2e4' });
    expect(g.moves[3]).toMatchObject({ ply: 4, moveNumber: 2, color: 'black' });
    expect(g.headers.ECO).toBe('C25');
  });

  it('opening name and family', () => {
    expect(openingFromEcoUrl('https://www.chess.com/openings/Scandinavian-Defense-2.exd5')).toEqual({
      openingName: 'Scandinavian Defense', openingFamily: 'Scandinavian Defense',
    });
    expect(openingFromEcoUrl('https://www.chess.com/openings/Vienna-Game-Max-Lange-Defense-3.Bc4')).toEqual({
      openingName: 'Vienna Game Max Lange Defense', openingFamily: 'Vienna Game',
    });
    // moves glued on with "..." end the name (they used to end up in it: "London System...4.e3 Bf5")
    expect(openingFromEcoUrl('https://www.chess.com/openings/London-System...4.e3-Bf5')).toEqual({
      openingName: 'London System', openingFamily: 'London System',
    });
    expect(openingFromEcoUrl('https://www.chess.com/openings/Kings-Indian-Attack...3.Bg2-e5').openingFamily).toBe('Kings Indian Attack');
  });

  it('matches the username whatever the letter case', () => {
    const raw = {
      rules: 'chess', pgn: SAMPLE, uuid: 'u1', url: 'x', end_time: 100, time_control: '180+2', time_class: 'blitz',
      rated: true,
      white: { username: 'SomePlayer', rating: 500, result: 'win' },
      black: { username: 'Someone', rating: 480, result: 'resigned' },
    };
    const r = chesscomGameToRecord(raw, 'SOMEPLAYER')!;
    expect(r).toMatchObject({
      id: 'u1', playerColor: 'white', result: 'win', termination: 'resignation', playedAt: 100000,
      playerRating: 500, opponentRating: 480, speed: 'blitz', plyCount: 4, openingFamily: 'Vienna Game',
    });
    expect(chesscomGameToRecord({ ...raw, rules: 'chess960' }, 'someplayer')).toBeNull();
    expect(chesscomGameToRecord(raw, 'nobody')).toBeNull();
    const asBlack = chesscomGameToRecord(raw, 'someone')!;
    expect(asBlack).toMatchObject({ playerColor: 'black', result: 'loss', termination: 'resignation' });
  });

  it('makeAppPgn round-trips', () => {
    const pgn = makeAppPgn({
      white: 'Me', black: 'Bot level 3', result: '1-0', timeControl: '300+3', date: new Date(2026, 10, 21),
      moves: [{ san: 'e4', clock: 301.5 }, { san: 'e5', clock: 302 }, { san: 'Qh5' }],
      termination: 'Me won by resignation',
    });
    const g = parseGame(pgn);
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Qh5']);
    expect(g.moves.map((m) => m.clock)).toEqual([301.5, 302, undefined]);
    expect(g.headers.Date).toBe('2026.11.21');
  });

  it.skipIf(!existsSync(ARCHIVES) || !existsSync(PROFILE))('every game of a chess.com download converts and parses', () => {
    const { username = '' } = JSON.parse(readFileSync(PROFILE, 'utf8')) as { username?: string };
    let count = 0;
    for (const f of readdirSync(ARCHIVES).filter((x) => x.endsWith('.json'))) {
      const { games } = JSON.parse(readFileSync(`${ARCHIVES}/${f}`, 'utf8')) as { games: unknown[] };
      for (const raw of games) {
        const rec = chesscomGameToRecord(raw, username.toUpperCase());
        expect(rec, `${f}: ${(raw as { url?: string }).url}`).not.toBeNull();
        const parsed = parseGame(rec!.pgn);
        expect(rec!.plyCount).toBe(parsed.moves.length);
        for (const m of parsed.moves) expect(m.clock === undefined || m.clock >= 0).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
  }, 30_000);
});
