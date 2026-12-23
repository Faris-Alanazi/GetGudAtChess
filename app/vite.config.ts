import { defineConfig } from 'vitest/config';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import type { Plugin } from 'vite';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileStore } from './server/fileStore.js';
import { autoBackup } from './server/autoBackup.js';
import { coach } from './server/coach/plugin.js';
import { vision } from './server/vision/plugin.js';
import { explorer } from './server/explorer/plugin.js';
import { cleanChesscomRequest } from './server/chesscomProxy.js';
import { ENGINE_ROUTE, engineFile } from './src/engine/files.js';

/** The app's version from package.json (used in the program name sent to chess.com), if it has one. */
function appVersion(root: string): string | undefined {
  try {
    const v = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version?: unknown }).version;
    return typeof v === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * "Sandbox" mode (npm run dev -- --mode sandbox) is for trying changes in a separate copy of
 * the app folder: its own port, its own cache and its own saved data, so the player's running
 * app and their real games are never touched. The keys are not copied: sandbox.local.json in the
 * copy holds only the path of the real app's keys file.
 */
function sandboxServer(root: string) {
  const file = path.join(root, 'sandbox.local.json');
  if (existsSync(file)) {
    try {
      // Windows PowerShell writes an invisible mark at the start of a file; JSON.parse refuses it.
      const cfg = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as { envFile?: string };
      if (cfg.envFile) process.env.CHESS_COACH_ENV_FILE = cfg.envFile;
    } catch (e) {
      // no keys in the sandbox: the coach simply says it has no key. Say why, so it is not a silent puzzle.
      console.warn(`sandbox.local.json could not be read (${e instanceof Error ? e.message : String(e)}): the sandbox runs without keys.`);
    }
  }
  const allow = [root];
  try {
    // node_modules may be a link to the real app's folder; its files must be allowed to be served
    allow.push(realpathSync(path.join(root, 'node_modules')));
  } catch {
    // no node_modules yet
  }
  return { port: 5174, strictPort: true, fs: { allow } };
}


/**
 * The bigger Stockfish builds (99 MB) are served from node_modules/stockfish/bin, never copied into
 * public/ (the published copy must not carry them). Only the names in src/engine/files.ts are served.
 * Sandbox only: /engine/lab.html, a blank page with cross-origin isolation, for measuring the
 * several-thread builds without changing the app's own headers.
 */
function engineFiles(root: string): Plugin {
  const dir = path.join(root, 'node_modules', 'stockfish', 'bin');
  const isolate = (res: import('node:http').ServerResponse) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  };
  const handler = (lab: boolean) => (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => {
    const url = (req.url ?? '').split('?')[0];
    if (lab && url === '/engine/lab.html') {
      isolate(res);
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>engine lab</title><p>engine lab</p>');
      return;
    }
    if (!url.startsWith(ENGINE_ROUTE)) return next();
    const f = engineFile(url.slice(ENGINE_ROUTE.length));
    const file = f && path.join(dir, f.name);
    if (!f || !file || !existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader('Content-Type', f.type);
    res.setHeader('Content-Length', String(statSync(file).size));
    res.setHeader('Cache-Control', 'max-age=3600');
    // a worker started from a cross-origin-isolated page must carry the same headers itself
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'engine-files',
    configureServer(server) { server.middlewares.use(handler(server.config.mode === 'sandbox')); },
    configurePreviewServer(server) { server.middlewares.use(handler(false)); },
  };
}

export default defineConfig(({ mode }) => {
  const sandbox = mode === 'sandbox';
  const root = process.cwd();
  return {
    // fileStore() comes last: it answers "not found" to every /api/ address the others did not take.
    plugins: [react(), tailwindcss(), engineFiles(root), coach(), vision(), explorer(), autoBackup(), fileStore()],
    cacheDir: sandbox ? '.vite-sandbox' : undefined,
    server: {
      port: 5173,
      ...(sandbox ? sandboxServer(root) : {}),
      // No automatic page reloads when a file changes: a long analysis run must not be
      // restarted by an edit or by OneDrive touching a file. Refresh the page to get new code.
      hmr: false,
      watch: { ignored: ['**/local-data/**', '**/local-backups/**', '**/.vite-sandbox/**'] },
      // chess.com's public feed goes through the dev server so the browser never
      // hits cross-site limits, and ETag / If-None-Match pass through untouched.
      proxy: {
        '/chesscom': {
          target: 'https://api.chess.com',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/chesscom/, ''),
          // Send only what chess.com needs: a plain program name, and none of the browser's own
          // headers (cookies, origin, referrer, sec-*). See server/chesscomProxy.ts.
          configure: (proxy) => {
            const version = appVersion(root);
            proxy.on('proxyReq', (proxyReq) => cleanChesscomRequest(proxyReq, version));
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
      // on a busy computer a test that needs a second can take ten: only a test that hangs may fail for its time
      testTimeout: 30_000,
    },
  };
});
