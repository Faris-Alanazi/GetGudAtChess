// One game analysed on the page that shows it ("Analyse this game" on the review page, "Save and analyse" after a game
// played here): the engine settings (engine, strength, engines at once) decide, every engine works on that one game,
// and the real time it took is saved with it like every other analysis (core/runner.ts).
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { AnalysisRunner } from '../../core';
import { workerUrlFor } from '../../engine/files';
import { budgetsFor, stampFor, type EngineChoice } from '../../engine/presets';
import { readEngineSettings } from '../../engine/settings';
import { engineCountHere } from '../../engine/workers';
import { useApp } from '../../store/useApp';

function stoppedError(): Error {
  const e = new Error('Analysis was stopped.');
  e.name = 'AbortError';
  return e;
}

/**
 * Analyses one game with the engine settings (or `choice`) and gives back the analysis with its timing. It does not
 * save it: the caller does. `onProgress` gets the searches done and planned (the plan grows when the deep looks start).
 */
export function analyseOneGame(
  game: GameRecord,
  o: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void; choice?: EngineChoice } = {},
): Promise<GameAnalysis> {
  const settings = useApp.getState().settings;
  const set = readEngineSettings(settings);
  const choice = o.choice ?? { engine: set.engine, strength: set.strength, lines: set.gradingLines };
  return new Promise<GameAnalysis>((resolve, reject) => {
    if (o.signal?.aborted) {
      reject(stoppedError());
      return;
    }
    let settled = false;
    const finish = (f: () => void) => {
      if (settled) return;
      settled = true;
      o.signal?.removeEventListener('abort', onAbort);
      f();
    };
    const r = new AnalysisRunner({
      workers: engineCountHere(choice.engine, settings.analysisWorkers),
      workerUrl: workerUrlFor(choice.engine, false),
      budgets: budgetsFor(choice.strength, choice.lines),
      stamp: stampFor(choice),
      choice,
      onGameDone: (a) => finish(() => resolve(a)),
      onProgress: (p) => { if (!settled) o.onProgress?.(p.positionsDone, p.positionsTotal); },
      onError: (_id, e) => finish(() => reject(e instanceof Error ? e : new Error(String(e)))),
    });
    function onAbort() {
      r.stop();
      finish(() => reject(stoppedError()));
    }
    o.signal?.addEventListener('abort', onAbort);
    r.start([game]);
  });
}
