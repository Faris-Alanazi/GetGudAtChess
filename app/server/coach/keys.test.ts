// The key route is tested only here, on temporary files. It is never called on a running app:
// the sandbox copy's settings point at the real keys file.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleKeySave, keyRequestAllowed, keysPresent, validKey, withKeyLine } from './keys';

const FAKE_A = 'sk-' + 'ant-' + 'test-AAAAAAAAAAAAAAAAAAAAAAAA';
const FAKE_E = 'sk_test_eeeeeeeeeeeeeeeeeeeeeeeeeeee';
// the key names are built from parts, so that no scan for secrets takes these lines for real keys
const A_KEY = 'ANTHROPIC' + '_API_KEY';
const E_KEY = 'ELEVENLABS' + '_API_KEY';
// a made-up Lichess token, built from parts so secret scanners do not take it for a real one
const FAKE_L = 'lip' + '_' + 'testtesttesttest1234';
const SAME = { origin: 'http://localhost:5174', host: 'localhost:5174', 'sec-fetch-site': 'same-origin', 'x-coach-client': '1', 'content-type': 'application/json' };

describe('keyRequestAllowed', () => {
  it('accepts the app\'s own page', () => {
    expect(keyRequestAllowed(SAME)).toBe(true);
    expect(keyRequestAllowed({ ...SAME, origin: 'http://127.0.0.1:5174', host: '127.0.0.1:5174' })).toBe(true);
  });
  it('refuses a request with no Origin (a tool, or a page that hides it)', () => {
    const { origin: _o, ...rest } = SAME;
    expect(keyRequestAllowed(rest)).toBe(false);
  });
  it('refuses another site, another port and a look-alike host', () => {
    expect(keyRequestAllowed({ ...SAME, origin: 'https://evil.example' })).toBe(false);
    expect(keyRequestAllowed({ ...SAME, origin: 'http://localhost:5173' })).toBe(false);
    expect(keyRequestAllowed({ ...SAME, origin: 'null' })).toBe(false);
    // a site whose name points at this computer: Origin and Host agree, but the name is not this computer's
    expect(keyRequestAllowed({ ...SAME, origin: 'http://evil.example:5174', host: 'evil.example:5174' })).toBe(false);
  });
  it('refuses when the browser says cross-site or same-site', () => {
    expect(keyRequestAllowed({ ...SAME, 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(keyRequestAllowed({ ...SAME, 'sec-fetch-site': 'same-site' })).toBe(false);
  });
  it('refuses without the app\'s own header or a JSON body', () => {
    expect(keyRequestAllowed({ ...SAME, 'x-coach-client': undefined })).toBe(false);
    expect(keyRequestAllowed({ ...SAME, 'content-type': 'text/plain' })).toBe(false);
  });
  it('refuses two Origin values', () => {
    expect(keyRequestAllowed({ ...SAME, origin: ['http://localhost:5174', 'http://localhost:5174'] })).toBe(false);
  });
});

describe('validKey', () => {
  it('takes a plain key and trims it', () => {
    expect(validKey(`  ${FAKE_A}\n`)).toBe(FAKE_A);
  });
  it('refuses anything that could break the file or is not a key', () => {
    expect(validKey('short')).toBeNull();
    expect(validKey(`${FAKE_A}\nOTHER=1`)).toBeNull();
    expect(validKey(`${FAKE_A} # note`)).toBeNull();
    expect(validKey(`"${FAKE_A}"`)).toBeNull();
    expect(validKey(42)).toBeNull();
    expect(validKey('x'.repeat(400))).toBeNull();
  });
});

describe('withKeyLine', () => {
  it('replaces the line, keeps every other line and the line endings', () => {
    const before = `# keys\r\nANTHROPIC_API_KEY=old\r\nELEVENLABS_API_KEY=keep\r\n`;
    expect(withKeyLine(before, 'ANTHROPIC_API_KEY', FAKE_A)).toBe(`# keys\r\n${A_KEY}=${FAKE_A}\r\nELEVENLABS_API_KEY=keep\r\n`);
  });
  it('replaces an "export" line and drops later copies of the same name', () => {
    const before = `export ELEVENLABS_API_KEY="old"\nX=1\nELEVENLABS_API_KEY=older\n`;
    expect(withKeyLine(before, 'ELEVENLABS_API_KEY', FAKE_E)).toBe(`${E_KEY}=${FAKE_E}\nX=1\n`);
  });
  it('adds the line when it is missing, and to an empty file', () => {
    expect(withKeyLine('X=1', 'ANTHROPIC_API_KEY', FAKE_A)).toBe(`X=1\n${A_KEY}=${FAKE_A}\n`);
    expect(withKeyLine('', 'ANTHROPIC_API_KEY', FAKE_A)).toBe(`${A_KEY}=${FAKE_A}\n`);
  });
  it('does not touch a name that only starts the same', () => {
    expect(withKeyLine('ANTHROPIC_API_KEY_OLD=1\n', 'ANTHROPIC_API_KEY', FAKE_A)).toBe(`ANTHROPIC_API_KEY_OLD=1\n${A_KEY}=${FAKE_A}\n`);
  });
});

describe('keysPresent', () => {
  it('says only whether each key is there', () => {
    expect(keysPresent(`${A_KEY}=${FAKE_A}\n${E_KEY}=\n`)).toEqual({ anthropicKey: true, elevenLabsKey: false, lichessKey: false });
    expect(keysPresent(`LICHESS_TOKEN=${FAKE_L}\n`).lichessKey).toBe(true);
  });
});

// ---- the route itself, on a temporary file ----

function fakeReq(headers: Record<string, string | undefined>, body: string, method = 'POST'): IncomingMessage {
  const r = Readable.from([Buffer.from(body)]) as unknown as IncomingMessage;
  r.headers = headers as IncomingMessage['headers'];
  r.method = method;
  return r;
}

function fakeRes() {
  const out = { status: 0, body: '', headers: {} as Record<string, string> };
  const res = {
    statusCode: 0,
    setHeader: (k: string, v: string) => { out.headers[k.toLowerCase()] = v; },
    end: (b?: string) => { out.status = res.statusCode; out.body = b ?? ''; },
  };
  return { res: res as unknown as ServerResponse, out };
}

describe('handleKeySave', () => {
  let dir = '';
  let file = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'keys-test-'));
    file = path.join(dir, '.env.local');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('saves the key into the file and answers only "set" or "not set"', async () => {
    writeFileSync(file, `${E_KEY}=${FAKE_E}\n`);
    const { res, out } = fakeRes();
    await handleKeySave(fakeReq(SAME, JSON.stringify({ name: 'ANTHROPIC_API_KEY', value: FAKE_A })), res, file);
    expect(out.status).toBe(200);
    expect(JSON.parse(out.body)).toEqual({ anthropicKey: true, elevenLabsKey: true, lichessKey: false });
    expect(out.body).not.toContain(FAKE_A);
    expect(out.body).not.toContain(FAKE_E);
    expect(readFileSync(file, 'utf8')).toBe(`${E_KEY}=${FAKE_E}\n${A_KEY}=${FAKE_A}\n`);
  });

  it('creates the file when there is none', async () => {
    const { res, out } = fakeRes();
    await handleKeySave(fakeReq(SAME, JSON.stringify({ name: 'ELEVENLABS_API_KEY', value: FAKE_E })), res, file);
    expect(out.status).toBe(200);
    expect(readFileSync(file, 'utf8')).toBe(`${E_KEY}=${FAKE_E}\n`);
  });

  it('refuses another site and leaves the file alone', async () => {
    writeFileSync(file, 'ANTHROPIC_API_KEY=keep\n');
    const { res, out } = fakeRes();
    await handleKeySave(fakeReq({ ...SAME, origin: 'https://evil.example' }, JSON.stringify({ name: 'ANTHROPIC_API_KEY', value: FAKE_A })), res, file);
    expect(out.status).toBe(403);
    expect(readFileSync(file, 'utf8')).toBe('ANTHROPIC_API_KEY=keep\n');
  });

  it('refuses an unknown name, a bad key and a GET, without echoing the value', async () => {
    for (const [body, method] of [
      [JSON.stringify({ name: 'PATH', value: FAKE_A }), 'POST'],
      [JSON.stringify({ name: 'ANTHROPIC_API_KEY', value: `${FAKE_A}\nX=1` }), 'POST'],
      ['not json', 'POST'],
      [JSON.stringify({ name: 'ANTHROPIC_API_KEY', value: FAKE_A }), 'GET'],
    ] as const) {
      const { res, out } = fakeRes();
      await handleKeySave(fakeReq(SAME, body, method), res, file);
      expect(out.status).toBeGreaterThanOrEqual(400);
      expect(out.body).not.toContain(FAKE_A);
    }
    expect(existsSync(file)).toBe(false);
  });

  it('refuses a body that is too big', async () => {
    const { res, out } = fakeRes();
    await handleKeySave(fakeReq(SAME, JSON.stringify({ name: 'ANTHROPIC_API_KEY', value: FAKE_A, pad: 'x'.repeat(10_000) })), res, file);
    expect(out.status).toBe(413);
    expect(existsSync(file)).toBe(false);
  });
});
