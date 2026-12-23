// The explorer() Vite plugin: GET /api/explorer?fen=… and /api/explorer/status (server/explorer/explorer.ts),
// the worldwide move numbers. Loaded through Vite like the coach, so it shares the app's TypeScript modules.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { refuseForeign } from '../guard.js';

type Handler = (req: IncomingMessage, res: ServerResponse, appRoot: string) => Promise<boolean>;

export function explorer(): Plugin {
  return {
    name: 'chess-coach-explorer',
    apply: 'serve',
    configureServer(server) {
      const appRoot = server.config.root;
      server.middlewares.use((req, res, next) => {
        const u = req.url ?? '';
        if (!u.startsWith('/api/explorer')) return next();
        // other websites open in the same browser must not use the app's Lichess key (see server/guard.ts)
        if (refuseForeign(req, res)) return;
        server
          .ssrLoadModule('/server/explorer/explorer.ts')
          .then((mod) => (mod.handleExplorer as Handler)(req, res, appRoot))
          .then(
            (done) => {
              if (!done) next();
            },
            (e: unknown) => {
              server.config.logger.error(`[explorer] ${e instanceof Error ? e.message : String(e)}`);
              if (!res.headersSent) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: 'The worldwide numbers could not be read. See the app window.' }));
              } else res.end();
            },
          );
      });
    },
  };
}
