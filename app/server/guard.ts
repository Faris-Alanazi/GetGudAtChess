// Keeps other websites away from the app's local helper (/api/... on the dev server).
//
// A page on another site, open in the same browser, can send "simple" requests to
// http://localhost:5173 without the browser asking first (for example a POST with a text/plain
// body). The browser hides the answer from that page, but the request itself still arrives and
// could save, delete or import data or spend the coach keys. Browsers say where a request comes
// from in the Sec-Fetch-Site header (and, on older browsers, the Origin header); this file reads
// those hints and refuses anything that did not come from the app's own pages.
//
// Requests with no browser hints at all (command-line tools, the app's own tests and audits) are
// let through: a web page cannot send a request without them in a modern browser.
import type { IncomingMessage, ServerResponse } from 'node:http';

type Headers = { [name: string]: string | string[] | undefined };

/** Every value of a header, or undefined when it is absent. */
function valuesOf(headers: Headers, name: string): string[] | undefined {
  const v = headers[name];
  if (v === undefined) return undefined;
  return Array.isArray(v) ? v : [v];
}

/** The host:port part of an Origin header, lower-case, or undefined when it is not a web address. */
function hostOfOrigin(origin: string): string | undefined {
  if (origin.trim().toLowerCase() === 'null') return undefined;
  try {
    const u = new URL(origin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    return u.host.toLowerCase();
  } catch {
    return undefined;
  }
}

/** True when the request came from the app's own pages (or from a tool that is not a browser). */
export function isFromThisApp(headers: Headers): boolean {
  // 1. Modern browsers say exactly where the request comes from.
  const site = valuesOf(headers, 'sec-fetch-site');
  if (site !== undefined) {
    return site.length > 0 && site.every((s) => {
      const v = s.trim().toLowerCase();
      return v === 'same-origin' || v === 'none';
    });
  }
  // 2. Older browsers: the page's address must be this very server (same host and port).
  const origin = valuesOf(headers, 'origin');
  if (origin !== undefined) {
    const hostValues = valuesOf(headers, 'host');
    const host = hostValues?.length === 1 ? hostValues[0].trim().toLowerCase() : undefined;
    if (!host) return false;
    return origin.length > 0 && origin.every((o) => hostOfOrigin(o) === host);
  }
  // 3. No browser hints at all.
  return true;
}

/**
 * Answers 403 and returns true when the request did not come from the app; otherwise returns
 * false and writes nothing. Call it first for every /api/ request.
 */
export function refuseForeign(req: IncomingMessage, res: ServerResponse): boolean {
  if (isFromThisApp((req.headers ?? {}) as Headers)) return false;
  res.statusCode = 403;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'This request did not come from the app.' }));
  return true;
}
