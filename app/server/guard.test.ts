import { describe, expect, it } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isFromThisApp, refuseForeign } from './guard.js';

describe('isFromThisApp', () => {
  it('accepts a request the browser marks as same-origin', () => {
    expect(isFromThisApp({ 'sec-fetch-site': 'same-origin', host: 'localhost:5173' })).toBe(true);
  });

  it('accepts a request the person typed or bookmarked (none)', () => {
    expect(isFromThisApp({ 'sec-fetch-site': 'none', host: 'localhost:5173' })).toBe(true);
  });

  it('refuses a request the browser marks as cross-site', () => {
    expect(isFromThisApp({ 'sec-fetch-site': 'cross-site', host: 'localhost:5173' })).toBe(false);
  });

  it('refuses a request the browser marks as same-site (another port on localhost)', () => {
    expect(isFromThisApp({ 'sec-fetch-site': 'same-site', host: 'localhost:5173' })).toBe(false);
  });

  it('trusts sec-fetch-site over origin when both are present', () => {
    expect(
      isFromThisApp({ 'sec-fetch-site': 'cross-site', origin: 'http://localhost:5173', host: 'localhost:5173' }),
    ).toBe(false);
  });

  it('accepts an origin whose host:port equals the host header', () => {
    expect(isFromThisApp({ origin: 'http://localhost:5173', host: 'localhost:5173' })).toBe(true);
  });

  it('refuses an origin with another host', () => {
    expect(isFromThisApp({ origin: 'http://evil.example', host: 'localhost:5173' })).toBe(false);
  });

  it('refuses an origin with another port', () => {
    expect(isFromThisApp({ origin: 'http://localhost:9999', host: 'localhost:5173' })).toBe(false);
  });

  it("refuses origin 'null'", () => {
    expect(isFromThisApp({ origin: 'null', host: 'localhost:5173' })).toBe(false);
  });

  it('refuses an origin when there is no host header to compare with', () => {
    expect(isFromThisApp({ origin: 'http://localhost:5173' })).toBe(false);
  });

  it('accepts a request with no browser hints at all (command-line tools, tests)', () => {
    expect(isFromThisApp({ host: 'localhost:5173' })).toBe(true);
    expect(isFromThisApp({})).toBe(true);
  });

  it('reads a header given as an array', () => {
    expect(isFromThisApp({ 'sec-fetch-site': ['same-origin'], host: 'localhost:5173' })).toBe(true);
    expect(isFromThisApp({ 'sec-fetch-site': ['cross-site'], host: 'localhost:5173' })).toBe(false);
    // every value must pass, so a mixed list is refused
    expect(isFromThisApp({ 'sec-fetch-site': ['same-origin', 'cross-site'], host: 'localhost:5173' })).toBe(false);
    expect(isFromThisApp({ origin: ['http://localhost:5173'], host: 'localhost:5173' })).toBe(true);
    expect(isFromThisApp({ origin: ['http://evil.example'], host: 'localhost:5173' })).toBe(false);
  });

  it('compares host and origin without caring about capital letters', () => {
    expect(isFromThisApp({ origin: 'http://localhost:5173', host: 'LocalHost:5173' })).toBe(true);
    expect(isFromThisApp({ origin: 'http://LOCALHOST:5173', host: 'localhost:5173' })).toBe(true);
    expect(isFromThisApp({ 'sec-fetch-site': 'Same-Origin', host: 'localhost:5173' })).toBe(true);
  });
});

function fakeRes() {
  const out = { statusCode: 200, headers: {} as Record<string, string>, body: '', ended: false };
  const res = {
    get statusCode() {
      return out.statusCode;
    },
    set statusCode(v: number) {
      out.statusCode = v;
    },
    setHeader(name: string, value: string) {
      out.headers[name.toLowerCase()] = value;
    },
    end(body?: string) {
      out.body = body ?? '';
      out.ended = true;
    },
  };
  return { res: res as unknown as ServerResponse, out };
}

describe('refuseForeign', () => {
  it('answers 403 with a JSON error for a foreign request and returns true', () => {
    const req = { headers: { 'sec-fetch-site': 'cross-site', host: 'localhost:5173' } } as unknown as IncomingMessage;
    const { res, out } = fakeRes();
    expect(refuseForeign(req, res)).toBe(true);
    expect(out.statusCode).toBe(403);
    expect(out.headers['content-type']).toMatch(/application\/json/);
    expect(JSON.parse(out.body)).toEqual({ error: 'This request did not come from the app.' });
    expect(out.ended).toBe(true);
  });

  it('writes nothing and returns false for a request from the app', () => {
    const req = { headers: { 'sec-fetch-site': 'same-origin', host: 'localhost:5173' } } as unknown as IncomingMessage;
    const { res, out } = fakeRes();
    expect(refuseForeign(req, res)).toBe(false);
    expect(out.statusCode).toBe(200);
    expect(out.headers).toEqual({});
    expect(out.ended).toBe(false);
  });
});
