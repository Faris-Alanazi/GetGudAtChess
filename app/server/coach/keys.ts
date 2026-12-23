// Saving a coach key from Settings (POST /api/coach/key).
//
// The key is written into the very file the server reads the keys from (env.ts). The answer only
// says whether each key is set: a key never goes back to the page, into a log or into an error.
// Only the app's own page may call it: the Origin header must be this computer's own address and
// the same host and port the request was sent to.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import type { KeyName } from './env';

export const KEY_NAMES: readonly KeyName[] = ['ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY', 'LICHESS_TOKEN'];

type Headers = { [name: string]: string | string[] | undefined };

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 4096;

function one(headers: Headers, name: string): string | undefined {
  const v = headers[name];
  if (Array.isArray(v)) return v.length === 1 ? v[0] : undefined;
  return v;
}

/** True only for a request from the app's own page on this computer. */
export function keyRequestAllowed(headers: Headers): boolean {
  if (Array.isArray(headers.origin)) return false;
  const origin = one(headers, 'origin');
  const host = one(headers, 'host')?.trim().toLowerCase();
  if (!origin || !host) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (!LOOPBACK.has(u.hostname.toLowerCase())) return false;
  if (u.host.toLowerCase() !== host) return false;
  const site = headers['sec-fetch-site'];
  if (site !== undefined && one(headers, 'sec-fetch-site')?.trim().toLowerCase() !== 'same-origin') return false;
  if (one(headers, 'x-coach-client') !== '1') return false;
  if (!/^application\/json\b/i.test(one(headers, 'content-type') ?? '')) return false;
  return true;
}

/** The key, trimmed, or null when it does not look like a key or could break the file. */
export function validKey(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return /^[A-Za-z0-9_\-.:]{16,300}$/.test(t) ? t : null;
}

/** The file's text with NAME=value in place of the old line (or added at the end). */
export function withKeyLine(text: string, name: KeyName, value: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.length ? text.split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const re = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
  const out: string[] = [];
  let done = false;
  for (const line of lines) {
    if (!re.test(line)) out.push(line);
    else if (!done) {
      out.push(`${name}=${value}`);
      done = true;
    }
  }
  if (!done) out.push(`${name}=${value}`);
  return out.join(eol) + eol;
}

/** Whether each key has a value in the file's text. Never the values. */
export function keysPresent(text: string): { anthropicKey: boolean; elevenLabsKey: boolean; lichessKey: boolean } {
  const has = (name: KeyName) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*["']?[^\\s"']`, 'm').test(text);
  return { anthropicKey: has('ANTHROPIC_API_KEY'), elevenLabsKey: has('ELEVENLABS_API_KEY'), lichessKey: has('LICHESS_TOKEN') };
}

function answer(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer | string>) {
    const b = typeof c === 'string' ? Buffer.from(c) : c;
    size += b.length;
    if (size > MAX_BODY) return null;
    chunks.push(b);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Handles POST /api/coach/key with { name, value }. `file` is the keys file the server reads.
 * `onSaved` lets the server forget what it had read before.
 */
export async function handleKeySave(req: IncomingMessage, res: ServerResponse, file: string, onSaved?: () => void): Promise<void> {
  if (req.method !== 'POST') return answer(res, 405, { error: 'Not allowed.' });
  if (!keyRequestAllowed((req.headers ?? {}) as Headers)) return answer(res, 403, { error: 'Not allowed.' });
  const raw = await readBody(req);
  if (raw === null) return answer(res, 413, { error: 'Too much.' });
  let body: { name?: unknown; value?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return answer(res, 400, { error: 'That could not be read.' });
  }
  const name = KEY_NAMES.find((n) => n === body?.name);
  if (!name) return answer(res, 400, { error: 'Unknown key.' });
  const value = validKey(body.value);
  if (!value) return answer(res, 400, { error: 'That does not look like a key.' });

  let text = '';
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return answer(res, 500, { error: 'The keys file could not be read.' });
  }
  const next = withKeyLine(text.replace(/^\uFEFF/, ''), name, value);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(tmp, next, { encoding: 'utf8', mode: 0o600 });
    await rename(tmp, file);
  } catch {
    await unlink(tmp).catch(() => {}); // never leave a copy of the keys lying around
    return answer(res, 500, { error: 'The key could not be saved.' });
  }
  onSaved?.();
  return answer(res, 200, keysPresent(next));
}
