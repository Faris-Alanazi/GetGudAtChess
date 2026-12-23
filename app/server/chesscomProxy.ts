// What the dev server sends on to chess.com's public feed (the /chesscom proxy in vite.config.ts).
// It introduces itself with a plain, generic program name (nothing personal: no name, no e-mail)
// and leaves out everything only a browser sends: cookies, where the page came from, and the
// browser's own sec-* and hint headers. ETag / If-None-Match still pass through untouched.

export const CHESSCOM_USER_AGENT_NAME = 'chess-coach-local';

/** `chess-coach-local/<version>` when the app has a version, else just `chess-coach-local`. */
export function chesscomUserAgent(version?: string): string {
  const v = version?.trim();
  return v ? `${CHESSCOM_USER_AGENT_NAME}/${v}` : CHESSCOM_USER_AGENT_NAME;
}

/** Headers a browser adds that chess.com does not need from this app. */
const BROWSER_ONLY = new Set([
  'cookie',
  'origin',
  'referer',
  'dnt',
  'upgrade-insecure-requests',
  'priority',
  'accept-language',
  'cache-control',
  'pragma',
]);

/** True for a header the proxy must drop before the request goes to chess.com. */
export function isBrowserOnlyHeader(name: string): boolean {
  const n = name.toLowerCase();
  return BROWSER_ONLY.has(n) || n.startsWith('sec-');
}

/** The small part of Node's outgoing request the proxy touches. */
export interface OutgoingHeaders {
  getHeaderNames(): string[];
  removeHeader(name: string): void;
  setHeader(name: string, value: string): void;
}

/** Cleans one outgoing request in place: browser-only headers off, the generic program name on. */
export function cleanChesscomRequest(req: OutgoingHeaders, version?: string): void {
  for (const name of req.getHeaderNames()) if (isBrowserOnlyHeader(name)) req.removeHeader(name);
  req.setHeader('user-agent', chesscomUserAgent(version));
}
