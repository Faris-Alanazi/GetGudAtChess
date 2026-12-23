// The coach() Vite plugin. It only wires the routes into the dev server: the route code
// (server/coach/routes.ts) is loaded through Vite itself, so it can share the app's TypeScript
// modules (src/core, src/eval) and is reloaded when it changes, without restarting the server.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { refuseForeign } from '../guard.js';

type Handler = (req: IncomingMessage, res: ServerResponse, appRoot: string) => Promise<boolean>;

export function coach(): Plugin {
  return {
    name: 'chess-coach-coach',
    apply: 'serve',
    configureServer(server) {
      const appRoot = server.config.root;
      server.middlewares.use((req, res, next) => {
        const u = req.url ?? '';
        // other websites open in the same browser must not spend the coach keys (see server/guard.ts)
        if (u.startsWith('/api/') && refuseForeign(req, res)) return;
        // /api/play/facts: the engine's facts about a move on the Play page. The same engine as the coach's, never the model
        if (!u.startsWith('/api/coach/') && !u.startsWith('/api/voice/') && !u.startsWith('/api/play/')) return next();
        server
          .ssrLoadModule('/server/coach/routes.ts')
          .then((mod) => (mod.handleCoach as Handler)(req, res, appRoot))
          .then(
            (done) => {
              if (!done) next();
            },
            (e: unknown) => {
              server.config.logger.error(`[coach] ${e instanceof Error ? e.message : String(e)}`);
              if (!res.headersSent) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: 'The coach could not start. See the dev server window.' }));
              } else res.end();
            },
          );
      });
    },
  };
}
