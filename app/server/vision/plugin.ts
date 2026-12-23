// The vision() Vite plugin: the routes of the engine's check of board vision (server/vision/routes.ts), and the
// background job that checks every analysed game once (server/vision/job.ts). Like the coach, the code is
// loaded through Vite, so it shares the app's TypeScript modules (src/core).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { refuseForeign } from '../guard.js';

type Handler = (req: IncomingMessage, res: ServerResponse, appRoot: string) => Promise<boolean>;

export function vision(): Plugin {
  return {
    name: 'chess-coach-vision',
    apply: 'serve',
    configureServer(server) {
      const appRoot = server.config.root;
      const load = () => server.ssrLoadModule('/server/vision/routes.ts');
      // start the background job soon after the server is up, even before anyone opens the practice
      server.httpServer?.once('listening', () => {
        load().then((m) => (m.startVisionJob as (root: string) => void)(appRoot))
          .catch((e: unknown) => server.config.logger.error(`[vision] ${e instanceof Error ? e.message : String(e)}`));
      });
      server.middlewares.use((req, res, next) => {
        const u = req.url ?? '';
        // other websites open in the same browser must not start the chess engines (see server/guard.ts)
        if (u.startsWith('/api/') && refuseForeign(req, res)) return;
        if (!u.startsWith('/api/vision/')) return next();
        load()
          .then((mod) => (mod.handleVision as Handler)(req, res, appRoot))
          .then(
            (done) => {
              if (!done) next();
            },
            (e: unknown) => {
              server.config.logger.error(`[vision] ${e instanceof Error ? e.message : String(e)}`);
              if (!res.headersSent) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: 'The board-vision check could not start. See the dev server window.' }));
              } else res.end();
            },
          );
      });
    },
  };
}

