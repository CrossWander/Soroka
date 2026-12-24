// `Soroka.exe --mcp` over stdio: the lines read from fd 0, and the call forwarded to the running Soroka signed as tb.mts signs it.
import crypto from 'node:crypto';
import { expect, test } from 'vitest';
import { forward, lineReader, mcpPort, timeoutFor } from '../src/mcpStdio';

test('mcpPort: SOROKA_PORT, never PORT — an agent\'s environment often sets PORT for its own dev server', () => {
  expect(mcpPort({ PORT: '3000' })).toBe(8765);
  expect(mcpPort({ SOROKA_PORT: '9000', PORT: '3000' })).toBe(9000);
  expect(mcpPort({ SOROKA_PORT: 'x' })).toBe(8765);
});

test('forward: a stand-in that never answers ends in a timeout, not a wait forever', async () => {
  const silent = ((_u: string, init: RequestInit) => new Promise((_ok, no) => init.signal?.addEventListener('abort', () => no(init.signal!.reason)))) as unknown as typeof fetch;
  await expect(forward('/draft', {}, { token: 'ab'.repeat(24), port: 8765, fetchFn: silent, timeoutMs: 50 })).rejects.toThrow('Soroka did not answer');
});

// chat_summary of 300–500 messages takes the AI past a minute: it was cut at 60 s with «Soroka did not answer» (review of Q56)
test('forward: a summary has minutes, the other calls a minute', () => {
  expect(timeoutFor('/summary?chat=x&n=500&via=mcp')).toBeGreaterThanOrEqual(170_000);
  expect(timeoutFor('/messages?chat=x&via=mcp')).toBe(60_000);
  expect(timeoutFor('/send-gif?via=mcp'), 'the user has 3 minutes to confirm a GIF').toBeGreaterThanOrEqual(185_000);
  expect(timeoutFor('/draft?via=mcp'), 'its countdown card waits under the mouse, 3 minutes at most').toBeGreaterThanOrEqual(185_000);
});

test('lines: split, joined, blank skipped', () => {
  const lines: string[] = [];
  const feed = lineReader(l => lines.push(l));
  feed('{"a":1}\n{"b"');
  feed(':2}\n\n');
  feed('{"c":3}\r\n');
  expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
});

const TOKEN = 'ab'.repeat(24);
const sign = (...parts: string[]) => crypto.createHmac('sha256', TOKEN).update(parts.join('\n')).digest('hex');
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
// A stand-in for Soroka's API: records the request, answers `body` with `status`, signed right unless `badSig`
function api(status: number, body: unknown, { badSig = false } = {}) {
  const seen: { url: string; method: string; headers: Record<string, string>; body: string }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    seen.push({ url: String(url), method: String(init.method), headers, body: String(init.body) });
    const text = JSON.stringify(body);
    return new Response(text, { status, headers: { 'x-sig': badSig ? 'f'.repeat(64) : sign(headers['x-nonce'], String(status), sha(text)) } });
  }) as unknown as typeof fetch;
  return { seen, fetchFn };
}

test('forward: signs like tb.mts, checks the answer', async () => {
  const ok = api(200, { draft: '7' });
  const before = Date.now();
  expect(await forward('/draft', { chat: 'c', text: 't' }, { token: TOKEN, port: 8765, fetchFn: ok.fetchFn })).toEqual({ draft: '7' });
  const [r] = ok.seen;
  expect(r.url).toBe('http://127.0.0.1:8765/draft');
  expect(r.method).toBe('POST');
  expect(JSON.parse(r.body)).toEqual({ chat: 'c', text: 't' });
  expect(r.headers['x-nonce']).toMatch(/^[0-9a-f]{32}$/);
  expect(Number(r.headers['x-ts'])).toBeGreaterThanOrEqual(before);
  expect(r.headers['x-sig']).toBe(sign('POST', '/draft', r.headers['x-ts'], r.headers['x-nonce']));
  expect(JSON.stringify(r)).not.toContain(TOKEN); // the token itself never travels

  await expect(forward('/draft', {}, { token: TOKEN, port: 8765, fetchFn: api(200, { draft: '8' }, { badSig: true }).fetchFn }))
    .rejects.toThrow('the answer was not signed by Soroka');
  const refused = (async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }) as unknown as typeof fetch;
  await expect(forward('/draft', {}, { token: TOKEN, port: 8765, fetchFn: refused })).rejects.toThrow('Soroka is not running');
  await expect(forward('/draft', {}, { token: TOKEN, port: 8765, fetchFn: api(403, { error: 'у списку «Не в ШІ»' }).fetchFn }))
    .rejects.toThrow('у списку «Не в ШІ»');
});

test('forward: no body is a GET, signed as one, the query in the signed path', async () => {
  const ok = api(200, [{ title: 'Техсинк' }]);
  expect(await forward('/chats?via=mcp', undefined, { token: TOKEN, port: 8765, fetchFn: ok.fetchFn })).toEqual([{ title: 'Техсинк' }]);
  const [r] = ok.seen;
  expect(r.method).toBe('GET');
  expect(r.body).toBe('undefined');
  expect(r.headers['x-sig']).toBe(sign('GET', '/chats?via=mcp', r.headers['x-ts'], r.headers['x-nonce']));
});
