// The engine's second look at the wins that got away (step 1 of the background job, server/vision/job.ts). The page "Win it"
// says "You were clearly winning here" about a position only when this look agrees; src/trainer/winit.ts names the
// positions. One small file per game in local-data/win_checks/, looked at again only when its turn or the rules change.
import { isChecked, spotOf, WIN_CHECKS, WIN_VERSION, type WinCheck } from '../../src/trainer/winit';
import { exists, gamesAndAnalyses, readAll, save } from '../coach/data';
import type { CoachEngine } from '../coach/nodeEngine';

export const WIN_NODES = 2_000_000;

export interface WinStatus { /** games that still wait for this look */ winsWaiting: number }

export async function checkWins(status: WinStatus, engines: CoachEngine[]): Promise<void> {
  const { games, analyses } = await gamesAndAnalyses();
  const have = new Map((await readAll<WinCheck>(WIN_CHECKS)).map((c) => [c.id, c]));
  const todo = [...games].sort((a, b) => b.playedAt - a.playedAt).flatMap((g) => {
    const a = analyses[g.id];
    const s = a?.moves?.length ? spotOf(g, a) : null;
    return s && !isChecked(s, have.get(g.id)) ? [s] : [];
  });
  status.winsWaiting = todo.length;
  let next = 0;
  await Promise.all(engines.map(async (engine) => {
    while (next < todo.length) {
      const s = todo[next++];
      let win: number | undefined;
      try {
        win = (await engine.analyse(s.fen, WIN_NODES, 1))[0]?.win;
      } catch {
        continue; // tried again on the next scan
      }
      if (win === undefined || !(await exists('games', s.gameId))) continue;
      const check: WinCheck = { id: s.gameId, version: WIN_VERSION, checkedAt: Date.now(), ply: s.ply, win };
      await save(WIN_CHECKS, check);
      status.winsWaiting--;
    }
  }));
}
