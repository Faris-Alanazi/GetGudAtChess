// Routes for the engine's check of board vision:
//   GET  /api/vision/status   how far the background job is (games checked of games analysed)
//   POST /api/vision/verify   { moves: [{ fenBefore, uci }] } -> { results: ('ok' | 'check' | 'differs')[] }
//                             for positions that are not in a saved game yet (a game being played)
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pictureOf } from '../../src/core/vision';
import { getEngine } from '../coach/nodeEngine';
import { jobStatus, scan, startVisionJob } from './job';
import { CHECK_NODES, checkDanger } from './verify';

export { startVisionJob };

const MAX_MOVES = 12;

function send(res: ServerResponse, code: number, body: unknown): true {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
  return true;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c: Buffer) => {
      data += c.toString('utf8');
      if (data.length > 200_000) reject(new Error('too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

export async function handleVision(req: IncomingMessage, res: ServerResponse, appRoot: string): Promise<boolean> {
  startVisionJob(appRoot);
  const url = (req.url ?? '').split('?')[0];
  if (url === '/api/vision/status' && req.method === 'GET') return send(res, 200, jobStatus());
  if (url === '/api/vision/scan' && req.method === 'POST') {
    void scan();
    return send(res, 200, jobStatus());
  }
  if (url === '/api/vision/verify' && req.method === 'POST') {
    let body: { moves?: { fenBefore?: unknown; uci?: unknown }[] };
    try {
      body = JSON.parse(await readBody(req)) as typeof body;
    } catch {
      return send(res, 400, { error: 'Bad request.' });
    }
    const moves = (body.moves ?? []).slice(0, MAX_MOVES);
    const engine = getEngine(appRoot);
    const results: ('ok' | 'check' | 'differs')[] = [];
    for (const m of moves) {
      const p = typeof m.fenBefore === 'string' && typeof m.uci === 'string' ? pictureOf(m.fenBefore, m.uci) : null;
      if (!p) {
        results.push('differs');
        continue;
      }
      try {
        results.push((await checkDanger(engine, p, CHECK_NODES)).status);
      } catch {
        results.push('differs');
      }
    }
    return send(res, 200, { results });
  }
  return false;
}
