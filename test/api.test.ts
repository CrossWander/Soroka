// The local API (api.ts) as `Soroka.exe --mcp` reaches it: a summary the caller gave up on stops (its reading and its AI), and a
// draft from an agent is signed with the agent's project, not «Claude».
import http from 'node:http';
import crypto from 'node:crypto';
import { afterAll, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ signal: undefined as AbortSignal | undefined, asked: () => {}, toast: vi.fn() }));
vi.mock('../src/base', () => ({ TOKEN: 'k', log: () => {}, errorText: (e: Error) => e.message, serial: (f: () => unknown) => f(),
  settings: { agentAccess: true, aiOff: false }, state: { calls: [], drafts: {} } }));
vi.mock('../src/teams', () => ({ findChat: (_p: string, chats: unknown[]) => chats[0] }));
vi.mock('../src/teamsSend', () => ({}));
vi.mock('../src/store', () => ({ readChats: async () => [{ id: 'c1', title: 'Олена', preview: '' }] }));
vi.mock('../src/filters', () => ({ aiSkipped: () => false, skippedAuthor: () => false, authorOf: () => '', skipDraft: () => false,
  wanted: () => true, notToAi: () => {}, forAi: (m: unknown) => m }));
vi.mock('../src/teamsWindow', () => ({ inChat: vi.fn(), readHistory: vi.fn() }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', chatsBack: async () => {} }));
vi.mock('../src/panel', () => ({ showDrafts: () => {} }));
vi.mock('../src/drafts', () => ({ withLabel: (x: string) => x, addDraft: () => 7 }));
vi.mock('../src/summary', () => ({ windowAnswer: (_id: string, _t: string, _p: string, _a: unknown, signal?: AbortSignal) => {
  h.signal = signal; h.asked();
  return new Promise(() => {}); // the AI still thinking
} }));
vi.mock('../src/toast', () => ({ toast: h.toast, confirmSend: vi.fn() }));
vi.mock('../src/callTimes', () => ({ callsOn: () => [], dayOf: () => '' }));
vi.mock('../src/asks', () => ({}));
vi.mock('../src/askAnswers', () => ({ hideAnswers: (a: unknown) => a }));

const PORT = 40_000 + Math.floor(Math.random() * 10_000);
process.env.PORT = String(PORT);
let server: http.Server | undefined;
const create = http.createServer.bind(http);
vi.spyOn(http, 'createServer').mockImplementation(((...a: Parameters<typeof http.createServer>) => (server = create(...a))) as typeof http.createServer);
const { startApi } = await import('../src/api');
const { t } = await import('../src/i18n');
startApi();
await new Promise(r => server!.once('listening', r));
afterAll(() => server?.close());

// a request signed as tb.mjs signs it
const request = (method: string, path: string, body?: unknown) => {
  const nonce = crypto.randomBytes(16).toString('hex'), ts = String(Date.now());
  const sig = crypto.createHmac('sha256', 'k').update([method, path, ts, nonce].join('\n')).digest('hex');
  const req = http.request({ host: '127.0.0.1', port: PORT, method, path, headers: { 'content-type': 'application/json', 'x-nonce': nonce, 'x-ts': ts, 'x-sig': sig } });
  req.on('error', () => {});
  req.end(body === undefined ? undefined : JSON.stringify(body));
  return req;
};

test('GET /summary: the caller gone (`--mcp` cut it at 60 s) stops the summary, its reading and its AI (2026-12-16)', async () => {
  const asked = new Promise<void>(r => { h.asked = r; });
  const req = request('GET', '/summary?chat=%D0%9E&n=300&via=mcp');
  await asked;
  expect(h.signal?.aborted).toBe(false);
  req.destroy();
  await vi.waitFor(() => expect(h.signal?.aborted).toBe(true));
});

test('POST /draft: from an agent (its project) the toast names the project; from tb.mjs it stays «Claude» (2026-12-16)', async () => {
  const answered = (req: http.ClientRequest) => new Promise(r => req.on('response', res => { res.resume(); res.on('end', r); }));
  await answered(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', project: 'soroka' }));
  expect(h.toast.mock.lastCall?.[0].title).toBe(t('toast.agentSuggests', { project: 'soroka' }));
  await answered(request('POST', '/draft', { chat: 'Олена', text: 'ok' }));
  expect(h.toast.mock.lastCall?.[0].title).toBe(t('toast.claudeSuggests'));
});
