/**
 * The Stockfish builds the app can run. Lite one-thread is a copy in public/engine (small, part of
 * the published copy). The others are served straight from node_modules/stockfish/bin by a small
 * route in vite.config.ts (/engine/sf/<file>), so the 99 MB files never enter public/ and a fresh
 * npm install has them too.
 */
export type EngineKind = 'lite' | 'full';

export const ENGINE_BUILDS: Record<EngineKind, { label: string; megabytes: number }> = {
  lite: { label: 'Stockfish 19 Lite', megabytes: 1.8 },
  full: { label: 'Stockfish 19', megabytes: 99 },
};

/** The address prefix of the files served from node_modules. */
export const ENGINE_ROUTE = '/engine/sf/';

const SERVED = new Set([
  'stockfish-19-single.js', 'stockfish-19-single.wasm',
  'stockfish-19.js', 'stockfish-19.wasm',
  'stockfish-19-lite.js', 'stockfish-19-lite.wasm',
  'stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm',
]);

/** A file the route may serve, by its exact name; null for anything else. */
export function engineFile(name: string): { name: string; type: string } | null {
  if (!SERVED.has(name)) return null;
  return { name, type: name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' };
}

/** The worker address for an engine; `threads` = the several-thread build (needs cross-origin isolation). */
export function workerUrlFor(kind: EngineKind, threads: boolean): string {
  if (kind === 'lite' && !threads) return '/engine/stockfish-19-lite-single.js';
  return `${ENGINE_ROUTE}stockfish-19${kind === 'lite' ? '-lite' : ''}${threads ? '' : '-single'}.js`;
}
