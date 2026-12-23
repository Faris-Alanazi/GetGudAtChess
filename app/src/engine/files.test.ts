import { describe, expect, it } from 'vitest';
import { ENGINE_BUILDS, engineFile, workerUrlFor } from './files';

describe('engine files', () => {
  it('serves the four builds by name, with the right type', () => {
    expect(engineFile('stockfish-19-single.js')).toEqual({ name: 'stockfish-19-single.js', type: 'text/javascript' });
    expect(engineFile('stockfish-19-single.wasm')?.type).toBe('application/wasm');
    expect(engineFile('stockfish-19.wasm')?.type).toBe('application/wasm');
    expect(engineFile('stockfish-19-lite.js')?.type).toBe('text/javascript');
  });
  it('refuses anything else (no path tricks)', () => {
    for (const bad of ['../package.json', 'stockfish-19-asm.js', 'x.wasm', '', 'stockfish-19-single.wasm/..', '%2e%2e/a.js']) {
      expect(engineFile(bad)).toBeNull();
    }
  });
  it('keeps Lite one-thread at its public address, the others under /engine/sf/', () => {
    expect(workerUrlFor('lite', false)).toBe('/engine/stockfish-19-lite-single.js');
    expect(workerUrlFor('full', false)).toBe('/engine/sf/stockfish-19-single.js');
    expect(workerUrlFor('full', true)).toBe('/engine/sf/stockfish-19.js');
    expect(workerUrlFor('lite', true)).toBe('/engine/sf/stockfish-19-lite.js');
  });
  it('lists the size class of each build', () => {
    expect(ENGINE_BUILDS.full.megabytes).toBeGreaterThan(90);
    expect(ENGINE_BUILDS.lite.megabytes).toBeLessThan(3);
  });
});
