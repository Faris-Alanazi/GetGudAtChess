// Measures the practice questions (Threat?, Chance?, and Safe? before letting go of the piece) exactly as the app makes them today,
// on the saved games. No engine. It only READS the saved data and writes a report to a folder of its own.
//   AUDIT_DATA    folder with games/, analyses/ and check_attempts/ (default: local-data of this app)
//   AUDIT_ROUNDS  how many 12-question rounds to make (default 100)
//   AUDIT_OUT     folder for the report (default: the system's temp folder + /chess-audit)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/drills.audit.ts
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Square } from 'chess.js';
import type { CheckAttempt, CheckKind, GameAnalysis, GameRecord } from '../../src/contracts/types';
import { load, nullMoveFen, winningCaptures } from '../../src/core/board';
import { makeCheckDrills, type CheckDrill } from '../../src/core/checks';
import { roundMix } from '../../src/eval';

const dataDir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const rounds = Number(process.env.AUDIT_ROUNDS || 100);
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const ROUND_SIZE = 12;
const KINDS: CheckKind[] = ['their_move', 'forcing', 'my_move_safe', 'loose_pieces'];

function readAll<T>(collection: string): T[] {
  const dir = path.join(dataDir, collection);
  if (!existsSync(dir)) return [];
  const out: T[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const v = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T | T[];
    if (Array.isArray(v)) out.push(...v);
    else out.push(v);
  }
  return out;
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const moveNo = (ply: number) => Math.ceil(ply / 2);

/** "Threat?": can one of the pieces the question calls attacked really be won, if the player did nothing about it? */
function threatIsReal(d: CheckDrill): 'check' | 'wins_material' | 'nothing_to_win' {
  const passed = nullMoveFen(d.fen);
  if (!passed) return 'check';
  const targets = new Set(d.squares ?? []);
  return winningCaptures(passed).some((c) => targets.has(c.uci.slice(2, 4))) ? 'wins_material' : 'nothing_to_win';
}

/** Loose pieces: is at least one of the unprotected pieces attacked by anything right now? */
function someLoosePieceIsAttacked(d: CheckDrill): boolean {
  const chess = load(d.fen);
  if (!chess) return false;
  return (d.squares ?? []).some((sq) => {
    const p = chess.get(sq as Square);
    return !!p && chess.attackers(sq as Square, p.color === 'w' ? 'b' : 'w').length > 0;
  });
}

describe('practice questions as they are made today', () => {
  it('measures where the questions come from and how hard they are', () => {
    const games = readAll<GameRecord>('games');
    const analyses: Record<string, GameAnalysis> = {};
    for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
    const attempts = readAll<CheckAttempt>('check_attempts');
    const mix = roundMix(attempts, ROUND_SIZE);

    const byKind = Object.fromEntries(KINDS.map((k) => [k, { n: 0, moves: [] as number[], answers: [] as number[] }])) as
      Record<CheckKind, { n: number; moves: number[]; answers: number[] }>;
    const distinctGames: number[] = [];
    const mostFromOneGame: number[] = [];
    let roundsWithNearTwins = 0;      // two questions from the same game, at most 3 moves apart
    let roundsWithSameKindTwins = 0;  // the same, and of the same kind
    let nearTwinPairs = 0;
    const threat = { check: 0, wins_material: 0, nothing_to_win: 0 };
    const loose = { attacked: 0, quiet: 0 };
    let made = 0;
    const examples: string[] = [];

    for (let r = 0; r < rounds; r++) {
      const seed = (Math.imul(r + 1, 2654435761) ^ 0x5bd1e995) & 0x7fffffff;
      const drills = makeCheckDrills(games, analyses, ROUND_SIZE, seed, mix);
      if (!drills.length) continue;
      made++;
      const perGame = new Map<string, CheckDrill[]>();
      for (const d of drills) {
        const b = byKind[d.kind];
        b.n++;
        b.moves.push(moveNo(d.ply));
        if (d.kind === 'their_move' || d.kind === 'loose_pieces') b.answers.push((d.squares ?? []).length);
        if (d.kind === 'their_move') threat[threatIsReal(d)]++;
        if (d.kind === 'loose_pieces') loose[someLoosePieceIsAttacked(d) ? 'attacked' : 'quiet']++;
        perGame.set(d.gameId, [...(perGame.get(d.gameId) ?? []), d]);
      }
      distinctGames.push(perGame.size);
      mostFromOneGame.push(Math.max(...[...perGame.values()].map((x) => x.length)));
      let near = false;
      let sameKind = false;
      for (const list of perGame.values()) {
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            if (Math.abs(list[i].ply - list[j].ply) <= 6) {
              near = true;
              nearTwinPairs++;
              if (list[i].kind === list[j].kind) sameKind = true;
            }
          }
        }
      }
      if (near) roundsWithNearTwins++;
      if (sameKind) roundsWithSameKindTwins++;
      if (r < 3) {
        examples.push(`Round ${r + 1}:`);
        drills.forEach((d, i) => examples.push(`  ${String(i + 1).padStart(2)}. ${d.kind.padEnd(13)} game ${d.gameId.slice(0, 8)} move ${String(moveNo(d.ply)).padStart(2)}  answers ${(d.squares ?? d.moves ?? []).join(',') || (d.safe === undefined ? '-' : d.safe ? 'safe' : 'not safe')}`));
      }
    }

    // what the player has answered so far
    const mine = attempts.filter((a) => a.source === 'drill');
    const answered = KINDS.map((k) => {
      const xs = mine.filter((a) => a.kind === k);
      const plies = xs.map((a) => Number(a.id.split(':')[2])).filter((n) => Number.isFinite(n));
      return {
        kind: k, answers: xs.length, right_percent: pct(xs.filter((a) => a.correct).length, xs.length),
        typical_seconds: Number.isNaN(median(xs.map((a) => a.ms / 1000))) ? null : Math.round(median(xs.map((a) => a.ms / 1000)) * 10) / 10,
        typical_move: plies.length ? median(plies.map(moveNo)) : null,
        from_first_10_moves_percent: pct(plies.filter((p) => moveNo(p) <= 10).length, plies.length),
      };
    });

    const summary = {
      data: { games: games.length, analysed: Object.keys(analyses).length, practice_answers_saved: attempts.length },
      rounds_made: made,
      mix_used: mix,
      per_kind: Object.fromEntries(KINDS.map((k) => {
        const b = byKind[k];
        return [k, {
          questions: b.n,
          typical_move_number: median(b.moves),
          from_first_10_moves_percent: pct(b.moves.filter((m) => m <= 10).length, b.n),
          from_first_15_moves_percent: pct(b.moves.filter((m) => m <= 15).length, b.n),
          after_move_25_percent: pct(b.moves.filter((m) => m > 25).length, b.n),
          one_answer_only_percent: b.answers.length ? pct(b.answers.filter((x) => x === 1).length, b.answers.length) : undefined,
        }];
      })),
      per_round: {
        different_games_typical: median(distinctGames),
        different_games_fewest: Math.min(...distinctGames),
        most_questions_from_one_game_typical: median(mostFromOneGame),
        most_questions_from_one_game_worst: Math.max(...mostFromOneGame),
        rounds_with_two_boards_from_the_same_game_3_moves_apart_percent: pct(roundsWithNearTwins, made),
        of_those_same_question_kind_percent: pct(roundsWithSameKindTwins, made),
        such_pairs_per_round: Math.round((nearTwinPairs / Math.max(1, made)) * 10) / 10,
      },
      threat_question: {
        questions: byKind.their_move.n,
        a_check_percent: pct(threat.check, byKind.their_move.n),
        attacked_piece_can_really_be_won_percent: pct(threat.wins_material, byKind.their_move.n),
        nothing_can_be_won_percent: pct(threat.nothing_to_win, byKind.their_move.n),
      },
      loose_pieces_question: {
        questions: byKind.loose_pieces.n,
        some_loose_piece_is_attacked_percent: pct(loose.attacked, byKind.loose_pieces.n),
        no_loose_piece_is_attacked_percent: pct(loose.quiet, byKind.loose_pieces.n),
      },
      his_answers_so_far: answered,
    };

    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'drills-summary.json'), JSON.stringify(summary, null, 1));
    writeFileSync(path.join(outDir, 'drills-examples.txt'), examples.join('\n'));
    console.log(JSON.stringify(summary, null, 1));
    console.log(examples.join('\n'));
    expect(made).toBeGreaterThan(0);
  });
});
