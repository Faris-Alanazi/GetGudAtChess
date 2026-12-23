import { describe, expect, it } from 'vitest';
import { chesscomUserAgent, cleanChesscomRequest, isBrowserOnlyHeader } from './chesscomProxy';

function fakeRequest(headers: Record<string, string>) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    h,
    getHeaderNames: () => [...h.keys()],
    removeHeader: (n: string) => void h.delete(n.toLowerCase()),
    setHeader: (n: string, v: string) => void h.set(n.toLowerCase(), v),
  };
}

describe('the chess.com proxy', () => {
  it('introduces itself with a plain generic program name', () => {
    expect(chesscomUserAgent('1.0.0')).toBe('chess-coach-local/1.0.0');
    expect(chesscomUserAgent()).toBe('chess-coach-local');
  });

  it('drops the browser-only headers and keeps what the feed needs', () => {
    const req = fakeRequest({
      cookie: 'a=b', origin: 'http://localhost:5173', referer: 'http://localhost:5173/',
      'sec-fetch-mode': 'cors', 'sec-fetch-site': 'same-origin', 'sec-ch-ua': '"Chromium"', 'sec-ch-ua-platform': '"Windows"',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome', 'accept-language': 'en', dnt: '1',
      accept: 'application/json', 'if-none-match': '"abc"', host: 'api.chess.com',
    });
    cleanChesscomRequest(req, '1.0.0');
    expect(Object.fromEntries(req.h)).toEqual({
      accept: 'application/json', 'if-none-match': '"abc"', host: 'api.chess.com', 'user-agent': 'chess-coach-local/1.0.0',
    });
    expect(isBrowserOnlyHeader('Sec-Fetch-Dest')).toBe(true);
    expect(isBrowserOnlyHeader('If-None-Match')).toBe(false);
  });
});
