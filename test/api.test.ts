// The local API (api.ts) as `Soroka.exe --mcp` reaches it: a summary the caller gave up on stops (its reading and its AI), and a
// draft from an agent is signed with the agent's project, not «Claude».
import http from 'node:http';
import crypto from 'node:crypto';
import { afterAll, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ found: [] as unknown[][], status: 'ready', back: 0, signal: undefined as AbortSignal | undefined, asked: () => {}, toast: vi.fn(), type: 'direct', lastFrom: '8:olena', autoSend: [] as any[],
  drafts: [] as any[], sent: [] as string[], given: [] as string[], looked: [] as unknown[][], newer: [] as unknown[],
  cards: [] as string[], read: [] as unknown[][], post: null as null | { id: string; author: string; mine: boolean; text: string; subject?: string }[], channels: [] as unknown[], refuse: null as Error | null, may: false, go: true, confirm: [] as unknown[][], sendErr: null as Error | null, twins: [] as object[], failed: [] as string[], seen: [] as unknown[][], logs: [] as string[], quotes: [] as unknown[][], listed: [] as string[], preview: '' }));
vi.mock('../src/agentFiles', () => ({ lookAt: async (files: unknown, own: string) => {
  h.seen.push([files, own]);
  if (!Array.isArray(files) || files.includes('bad')) throw Object.assign(new Error('files: not there: bad'), { status: 400 });
  return files.map(path => ({ path, size: 2048, at: 5 }));
} }));
vi.mock('../src/base', () => ({ TOKEN: 'k', data: 'C:\\own', log: (s: string) => { h.logs.push(s); }, errorText: (e: Error) => e.message, serial: (f: () => unknown) => f(),
  settings: { agentAccess: true, aiOff: false }, saveState() {}, state: { calls: [], drafts: {}, get autoSend() { return h.autoSend; }, set autoSend(v) { h.autoSend = v; } } }));
vi.mock('../src/teams', () => ({ findChat: (p: string, chats: unknown[], one?: boolean) => { h.found.push([p, !!one]); return chats[0]; } }));
vi.mock('../src/teamsSend', () => ({}));
vi.mock('../src/sendDirect', () => ({ sendTo: async (c: { id: string }, _text: string, _attach?: unknown, quote?: { id: string }) => { if (h.sendErr) throw h.sendErr; h.sent.push(quote ? `${c.id} #${quote.id}` : c.id); } }));
vi.mock('../src/quotes', () => ({ quoteBy: async (chat: string, id: string) => { h.quotes.push([chat, id]); return { 1001: { id, from: '8:orgid:1', who: 'Марко Тест', text: 'коли реліз?' }, 1002: { id, from: '8:orgid:3', who: 'Прихований', text: 'секрет' }, 1003: { id, from: '8:orgid:2', who: 'Прихований', text: 'моє', mine: true } }[id]; },
  quoteLine: (q: { who: string; text: string }) => `↩ ${q.who}: ${q.text}` }));
vi.mock('../src/store', () => ({ readChats: async () => [{ id: 'c1', title: 'Олена', preview: h.preview, time: '10:42', type: h.type, lastFrom: h.lastFrom }, ...h.twins],
  thread: async () => h.post,
  place: async (conv: string) => (conv === '19:pos@thread.tacv2' ? 'POS 2.0 · General' : '') }));
vi.mock('../src/channelRead', () => ({ readChannels: async (o: unknown) => { h.channels.push(o); if (h.refuse) throw h.refuse; return { channels: [], skipped: 0 }; },
  postNews: async (key: string, q: object) => { h.channels.push(['news', key, q]); return { channel: 'Команда · Загальний', total: 0, messages: [] }; },
  readPost: async (...a: unknown[]) => { h.channels.push(a); return { channel: 'Команда · Загальний', total: 1, messages: [] }; } }));
vi.mock('../src/chatSearch', () => ({ findTalks: async (o: unknown) => { h.channels.push(o); if (h.refuse) throw h.refuse; return { chats: 2, total: 0, skipped: 0, talks: [] }; } }));
vi.mock('../src/filters', () => ({ aiSkipped: (title: string) => h.listed.includes(title), skippedAuthor: (who: string, id?: string) => who === 'Прихований' || id === '8:hidden', lastHidden: (c: { lastFrom?: string }) => c.lastFrom === '8:hidden', skipDraft: () => false,
  wanted: () => true, notToAi: () => {}, forAi: (m: unknown) => m }));
vi.mock('../src/teamsWindow', () => ({ inChat: async (id: string) => { h.sent.push(`opened ${id}`); }, readHistory: vi.fn(), openInTeams() {} }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, chatsBack: async () => { h.back++; } }));
vi.mock('../src/panel', () => ({ showDrafts: () => {} }));
vi.mock('../src/drafts', () => ({ withLabel: (x: string) => `🤖 ${x}`, addDraft: (d: unknown) => { h.drafts.push(d); return '7'; }, agentCard: (n: string) => { h.cards.push(n); }, sendFailed: (n: string, e: Error) => { h.failed.push(`${n}: ${e.message}`); }, failedCard: (c: { title: string }, e: Error) => { h.failed.push(`${c.title}: ${e.message}`); },
  sendDraft: async (n: string, text: string, quote?: boolean, allow?: boolean, told?: boolean) => { if (h.sendErr) throw h.sendErr; h.sent.push(`${n}: ${text}${quote ? ' (quote)' : ''}${allow ? ' (today)' : ''}${told ? ' (told)' : ''}`); } }));
vi.mock('../src/summary', () => ({ windowAnswer: (_id: string, _t: string, _p: string, _a: unknown, signal?: AbortSignal) => {
  h.signal = signal; h.asked();
  return new Promise(() => {}); // the AI still thinking
} }));
vi.mock('../src/toast', () => ({ toast: h.toast, confirmSend: async (title: string, text: string, send: () => Promise<unknown>) => { h.confirm.push([title, text]); return h.go ? { sent: await send() } : null; } }));
vi.mock('../src/callTimes', () => ({ callsOn: () => [], dayOf: () => '' }));
vi.mock('../src/asks', () => ({}));
vi.mock('../src/askAnswers', () => ({ hideAnswers: (a: unknown) => a }));
vi.mock('../src/later', () => ({ readBy: async (...a: unknown[]) => { h.read.push(a); }, given: (k: string, at?: number) => { h.given.push(at === undefined ? k : `${k} ${at}`); }, sinceFor: () => 1000, isHanded: () => h.may, NEWS: 10, firstGiven: (k: string, at: number) => { h.given.push(`first ${k} ${at}`); },
  newer: async (d: { chatId: string; post?: string }, after: number) => { h.looked.push([d.chatId, d.post, after]); return h.newer; } }));

const PORT = 40_000 + Math.floor(Math.random() * 10_000);
process.env.PORT = String(PORT);
let server: http.Server | undefined;
const create = http.createServer.bind(http);
vi.spyOn(http, 'createServer').mockImplementation(((...a: Parameters<typeof http.createServer>) => (server = create(...a))) as typeof http.createServer);
const { startApi } = await import('../src/api');
const { t, current } = await import('../src/i18n');
const HERE = 'c:\\work\\soroka';
const started = Date.now();
startApi();
await new Promise(r => server!.once('listening', r));
afterAll(() => server?.close());

// a request signed as tb.mts signs it
const request = (method: string, path: string, body?: unknown, { ts = String(Date.now()), nonce = crypto.randomBytes(16).toString('hex'), signed = body }: { ts?: string; nonce?: string; signed?: unknown } = {}) => {
  const hash = crypto.createHash('sha256').update(signed === undefined ? '' : JSON.stringify(signed)).digest('hex');
  const sig = crypto.createHmac('sha256', 'k').update([method, path, ts, nonce, hash].join('\n')).digest('hex');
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

test('POST /draft: an agent\'s card is its project\'s, from tb.mts «Claude»\'s (2026-12-16); each comes up in the corner too', async () => {
  h.drafts.length = h.cards.length = 0;
  const answered = (req: http.ClientRequest) => new Promise(r => req.on('response', res => { res.resume(); res.on('end', r); }));
  await answered(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', project: 'soroka' }));
  await answered(request('POST', '/draft', { chat: 'Олена', text: 'ok' }));
  expect([h.drafts.map(d => d.project), h.cards]).toEqual([['soroka', 'Claude'], ['7', '7']]);
});

// The user let this agent write into this one-on-one today (src/autoSend.ts): its reply goes at once, a quiet card says so;
// another agent, or a group chat, still gets a card (2026-12-16)
test('POST /draft: an agent with leave for this one-on-one sends at once; another agent or a group gets a card', async () => {
  const answer = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  h.autoSend = [{ chatId: 'c1', title: 'Олена', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  h.drafts.length = h.sent.length = 0;
  const mine = { project: 'soroka', agent: 'C:\\Work\\soroka', send: true };
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'Так, о 15:00', ...mine }))).toEqual({ sent: true });
  expect([h.sent, h.drafts.length]).toEqual([['c1'], 0]);
  expect(h.toast.mock.lastCall?.[0], 'the only word of it: whole, never dropped').toMatchObject({ title: t('toast.agentSent', { project: 'soroka' }), full: true, first: true });
  for (const agent of ['D:\\clones\\soroka', 'tb.mts', undefined]) expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', ...mine, agent })), 'another folder of that name').toEqual({ draft: '7', why: 'leave' });
  h.drafts.length = 0;
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', project: 'other' }))).toEqual({ draft: '7' });
  h.type = 'group';
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', ...mine }))).toEqual({ draft: '7', why: 'leave' });
  expect(h.sent).toEqual(['c1']);
  expect(h.drafts.map(d => [d.project, d.direct])).toEqual([['other', true], ['soroka', false]]);
  h.type = 'direct';
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'ok', ...mine, send: false })), 'asked for a draft only').toEqual({ draft: '7' });
  expect(h.sent).toEqual(['c1']);
  h.autoSend[0].agent = 'tb.mts';
  expect(await answer(request('POST', '/draft', { chat: 'Олена', text: 'ok' })), 'tb.mts has no send: as it was').toEqual({ sent: true });
  h.type = 'direct'; h.autoSend = [];
});

// A channel post handed to the agent (channelPost.ts): its reply comes back with the post's key and becomes a card for the
// post's thread — never sent at once, whatever leave there is; a channel Soroka does not know is no post (2026-12-17)
test('POST /draft: a post\'s key makes a card for its thread; never at once; an unknown channel is 404', async () => {
  const answer = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
  h.autoSend = [{ chatId: '19:pos@thread.tacv2', title: 'POS 2.0 · General', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  h.drafts.length = h.sent.length = 0;
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'post:19:pos@thread.tacv2/1766000000000', text: 'Це очікувана поведінка', project: 'soroka' })))
    .toEqual({ status: 200, draft: '7' });
  expect(h.sent).toEqual([]);
  expect(h.drafts.map(d => [d.chatId, d.post, d.title, d.direct, d.from])).toEqual([['19:pos@thread.tacv2', '1766000000000', 'POS 2.0 · General', false, 'ai']]);
  expect((await answer(request('POST', '/draft?via=mcp', { chat: 'post:19:other@thread.tacv2/1', text: 'x', project: 'soroka' }))).status).toBe(404);
  h.autoSend = [];
});

// 2026-12-17 («а не было ли после меня сообщений», chats too): an agent's card carries when the agent got the chat and what was
// written there since; an agent with leave whose chat moved on meanwhile gets a card, not a message sent at once
test('POST /draft: the card has what came after the agent got the chat or post; with leave, news make it a card', async () => {
  const answer = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  h.drafts.length = h.sent.length = h.looked.length = 0;
  h.newer = [{ who: 'Олена', text: 'Вже не треба', at: 1200 }];
  h.autoSend = [{ chatId: 'c1', title: 'Олена', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  expect(await answer(request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'Так', project: 'soroka' }))).toEqual({ draft: '7', later: h.newer });
  await answer(request('POST', '/draft?via=mcp', { chat: 'post:19:pos@thread.tacv2/1766000000000', text: 'Так', project: 'soroka' }));
  expect([h.sent, h.looked]).toEqual([[], [['c1', undefined, 1000], ['19:pos@thread.tacv2', '1766000000000', 1000]]]);
  expect(h.drafts.map(d => [d.since, d.later])).toEqual([[1000, h.newer], [1000, h.newer]]);
  h.newer = []; h.autoSend = [];
});

test('GET /messages: the chat counts as given to the agent from then, a hidden person\'s message aside (later.ts readBy)', async () => {
  const tw = await import('../src/teamsWindow');
  vi.mocked(tw.readHistory).mockResolvedValue({ msgs: [] } as never);
  const before = Date.now();
  await new Promise(r => request('GET', '/messages?chat=%D0%9E&via=mcp').on('response', res => { res.resume(); res.on('end', r); }));
  expect(h.read.map(a => a.slice(0, 2))).toEqual([['c1', { chatId: 'c1' }]]);
  expect(h.read[0][2]).toBeGreaterThanOrEqual(before);
});

// 2026-12-30, the security scan: «send» is the agent's own word, and a message it read may have put it there. A reply told to go is asked about,
// never sent by itself: in the agent's session where the user handed the chat over with «↗», elsewhere on Soroka's card
test('POST /draft with send: nothing goes by itself, handed over or not; a client that cannot ask, or a chat not handed over, gets a card', async () => {
  h.drafts.length = h.sent.length = h.cards.length = 0; h.toast.mockClear(); h.newer = [];
  h.may = true;
  expect(Object.keys(await told())).toEqual(['status', 'ask']);
  expect([h.sent, h.cards]).toEqual([[], []]);
  expect(await told({ asks: false })).toEqual({ status: 200, draft: '7', why: 'leave' });
  expect(await told({ send: 'yes' }), 'only true asks').toEqual({ status: 200, draft: '7' });
  h.may = false;
  expect(await told()).toEqual({ status: 200, draft: '7', why: 'leave' });
  expect(await told({ chat: 'post:19:pos@thread.tacv2/1766000000000' })).toEqual({ status: 200, draft: '7', why: 'leave' });
  expect([h.sent, h.cards, h.toast.mock.calls]).toEqual([[], ['7', '7', '7', '7'], []]);
});
test('POST /draft with send: news since the agent got the chat goes to the agent, no card, and is no news the next time', async () => {
  const answer = () => new Promise<any>(r => request('POST', '/draft?via=mcp', { chat: 'Олена', text: 'Так', project: 'soroka', send: true })
    .on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  h.drafts.length = h.sent.length = h.given.length = 0;
  h.may = true;
  const news = [{ who: 'Олена', text: 'Вже не треба', at: 1200 }, { who: 'Я', text: 'Ок', at: 1300, mine: true }];
  h.newer = news;
  expect(await answer()).toEqual({ later: news });
  expect([h.sent, h.drafts, h.given]).toEqual([[], [], ['c1 1300']]);
  // words of someone kept from the AI: the agent cannot weigh them, so the user does, on a card
  h.given.length = 0; h.newer = [...news, { who: 'Прихований', text: 'секрет', at: 1400 }];
  expect(await answer()).toEqual({ draft: '7', why: 'hidden', later: news });
  expect([h.sent, h.given, h.drafts[0].later.length]).toEqual([[], [], 3]);
  // one of them under a new name, known by the id alone; no id goes to the agent, the others' neither
  h.newer = [{ ...news[0]!, from: '8:olena' }, { who: 'Марік', text: 'секрет', at: 1400, from: '8:hidden' }];
  expect(await answer()).toEqual({ draft: '7', why: 'hidden', later: [news[0]] });
  // a full list: more may have come before it, so the chat counts as told only once the agent reads it again
  const ten = Array.from({ length: 10 }, (_, i) => ({ who: 'Олена', text: `${i}`, at: 1200 + i }));
  h.given.length = 0; h.newer = ten;
  expect([await answer(), h.given]).toEqual([{ later: ten, more: true }, []]);
  h.newer = []; h.may = false;
});

// 2026-12-27: «может можно давать разрешение сразу из чата?»: where a reply told to go would wait on a card, Soroka gives `--mcp` a
// question for the agent's own session, and the answer sends it or leaves the card
const say = (path: string, body: object) => new Promise<any>(r => request('POST', `${path}?via=mcp`, body)
  .on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
const told = (over: object = {}) => say('/draft', { chat: 'Олена', text: 'Так', project: 'soroka', send: true, asks: true, ...over });
test('GET /chats and /unread: the last words of a listed person under a new name stay out, and nobody\'s id goes along', async () => {
  const list = (path: string) => new Promise<any>(r => request('GET', path).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  const was = h.preview; h.preview = 'Марік: секрет';
  for (const [from, shown] of [['8:olena', 'Марік: секрет'], ['8:hidden', '']] as const) {
    h.lastFrom = from;
    for (const path of ['/chats', '/unread']) expect((await list(path))[0], path).toEqual({ id: 'c1', title: 'Олена', preview: shown, time: '10:42', type: 'direct', ...(shown ? {} : { lastText: '' }) });
  }
  h.lastFrom = '8:olena'; h.preview = was;
});
test('POST /draft with asks: a question with the chat and the whole text, no card and nothing sent; not with news', async () => {
  h.drafts.length = h.sent.length = 0; h.toast.mockClear(); h.may = true; h.newer = [];
  const { ask } = await told();
  expect(ask).toEqual({ id: expect.stringMatching(/^[\w-]{20,}$/), message: `${t('agent.sendAsk', { where: t('agent.toOne', { title: 'Олена' }) })}\n\n🤖 Так` });
  h.type = 'group';
  expect((await told()).ask.message).toBe(`${t('agent.sendAsk', { where: t('agent.toMany', { title: 'Олена' }) })}\n\n🤖 Так`);
  h.type = 'direct';
  expect((await told({ chat: 'post:19:pos@thread.tacv2/1766000000000' })).ask.message).toContain(t('drafts.thread', { title: 'POS 2.0 · General' }));
  expect([h.sent, h.drafts, h.toast.mock.calls]).toEqual([[], [], []]);
  h.newer = [{ who: 'Прихований', text: 'секрет', at: 1400 }];
  expect((await told()).why).toBe('hidden');
  h.newer = [];
});
test('POST /draft-answer: yes sends that very text and gives no leave, whatever it says; no leaves a quiet card; unanswered, a card with its toast', async () => {
  const answer = async (o: object) => { const { ask } = await told(); h.drafts.length = h.sent.length = h.cards.length = 0;
    return { got: await say('/draft-answer', { ask: ask.id, ...o }), sent: h.sent.slice(), cards: h.drafts.length, toasts: h.cards.length, id: ask.id }; };
  expect(await answer({ answer: 'accept', today: false, text: 'інше', chat: 'c2' })).toMatchObject({ got: { status: 200, sent: true }, sent: ['7: Так (told)'], cards: 1, toasts: 0 });
  expect(await answer({ answer: 'accept', today: true })).toMatchObject({ got: { status: 200, sent: true }, sent: ['7: Так (told)'] });
  expect(await answer({ answer: 'decline' })).toMatchObject({ got: { status: 200, draft: '7', why: 'declined' }, sent: [], cards: 1, toasts: 0 });
  expect(await answer({ answer: 'cancel' })).toMatchObject({ got: { status: 200, draft: '7', why: 'leave' }, sent: [], cards: 1, toasts: 1 });
  expect(await answer({ answer: 'yes' }), 'only accept sends').toMatchObject({ got: { status: 200, draft: '7', why: 'leave' }, sent: [] });
  h.sendErr = new Error('no chat');
  const failed = await answer({ answer: 'accept' });
  h.sendErr = null;
  expect(failed.got).toEqual({ status: 200, draft: '7', why: 'failed', error: 'no chat' });
  h.sent.length = 0;
  expect([(await say('/draft-answer', { ask: failed.id, answer: 'accept' })).status, h.sent], 'answered once').toEqual([404, []]);
});

// 2026-12-27: «почему файл не скинул?»: a file goes only on the user's own yes, whatever leave there is
const LOG = 'C:\\Звіти\\каса.log', FILES = [{ path: LOG, size: 2048, at: 5 }];
test('POST /draft with files: always on Soroka\'s own card, whatever leave there is and whatever the agent\'s program can ask', async () => {
  h.drafts.length = h.sent.length = h.cards.length = h.logs.length = 0; h.newer = []; h.may = true;
  h.autoSend = [{ chatId: 'c1', title: 'Олена', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  expect(await told({ files: [LOG], agent: HERE })).toEqual({ status: 200, draft: '7', why: 'files' });
  expect(h.logs.join()).toMatch(/^draft: with files: 1, 2 KB,(?!.*каса)/);
  expect(await told({ files: [LOG], send: false, text: ' ' })).toEqual({ status: 200, draft: '7' });
  expect([h.sent, h.seen.at(-1), h.cards]).toEqual([[], [[LOG], 'C:\\own'], ['7', '7']]);
  expect(h.drafts.map(d => [d.text, d.files])).toEqual([['Так', FILES], ['', FILES]]);
  h.autoSend = [];
});
test('POST /draft with files refused: a bad one, a channel post\'s thread, neither text nor files; nothing asked, no card', async () => {
  h.drafts.length = h.sent.length = h.logs.length = 0;
  expect(await told({ files: ['bad'] })).toEqual({ status: 400, error: 'files: not there: bad' });
  expect(h.logs, 'the log has the reason, never a path').toEqual(['draft: files refused: not there']);
  expect(await told({ files: 'C:\\a.txt' })).toMatchObject({ status: 400 });
  expect(await told({ files: [LOG], chat: 'post:19:pos@thread.tacv2/1766000000000' })).toEqual({ status: 400, error: expect.stringMatching(/channel/) });
  expect(await told({ text: '' })).toMatchObject({ status: 400, error: 'chat and text required' });
  expect([h.drafts, h.sent]).toEqual([[], []]);
});

// An agent reads the channels (channelRead.ts): the two routes hand its parameters on and its refusals back
// 2026-12-29: «чтобы ответ от агента мог быть с цитатой сообщения, как это в тимсе»
test('POST /draft with a quote: the message by its number in this chat, on the card, in the question and with what goes at once', async () => {
  const quote = { id: '1001', from: '8:orgid:1', who: 'Марко Тест', text: 'коли реліз?' };
  h.drafts.length = h.sent.length = h.quotes.length = 0; h.toast.mockClear(); h.may = true; h.newer = [];
  expect(await told({ send: false, quote: '#1001' })).toEqual({ status: 200, draft: '7' });
  expect([h.quotes, h.drafts[0].quote]).toEqual([[['c1', '1001']], quote]);
  const { ask } = await told({ quote: '1001' });
  expect(ask.message).toBe(`${t('agent.sendAsk', { where: `${t('agent.toOne', { title: 'Олена' })}\n${t('agent.quotes', { said: 'Марко Тест: коли реліз?' })}` })}\n\n🤖 Так`);
  expect((await say('/draft-answer', { ask: ask.id, answer: 'accept' })).sent).toBe(true);
  h.autoSend = [{ chatId: 'c1', title: 'Олена', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  expect(await told({ quote: '1001', agent: HERE })).toEqual({ status: 200, sent: true });
  h.autoSend = [];
  expect(h.sent).toEqual(['7: Так (quote) (told)', 'c1 #1001']);
  expect(h.toast.mock.lastCall?.[0].message, 'what went, then the quote').toBe(`${t('agent.toOne', { title: 'Олена' })}\nТак\n↩ Марко Тест: коли реліз?`);
});
test('POST /draft: no message with this number, or one of a person on «Не в ШІ»: refused alike, no card; a post\'s thread needs none', async () => {
  h.drafts.length = h.sent.length = h.quotes.length = 0;
  const no = await told({ quote: '7' });
  expect(no).toEqual({ status: 404, error: expect.stringContaining('read_chat') });
  expect(await told({ quote: '1002' })).toEqual(no);
  expect([h.drafts, h.sent]).toEqual([[], []]);
  h.quotes.length = 0;
  expect((await told({ chat: 'post:19:pos@thread.tacv2/1766000000000', send: false, quote: '1001' })).draft).toBe('7');
  expect([h.quotes, h.drafts[0].quote]).toEqual([[], undefined]);
});
test('the user\'s own message may be quoted, whatever «Не в ШІ» has', async () => {
  h.drafts.length = 0;
  expect(await told({ send: false, quote: '1003' })).toEqual({ status: 200, draft: '7' });
  expect(h.drafts[0].quote).toMatchObject({ text: 'моє', mine: true });
});
// The scan of 2026-12-30: the cards went out whole but for what was known to be another's words
test('GET /drafts: a card\'s state and text alone; of a chat on «Не в ШІ», by its name now or when the card came, the agent\'s own words and no others', async () => {
  const { state } = await import('../src/base');
  const own = { status: 'pending', at: 1, text: 'мій текст', last: 'секрет', msgs: [{ text: 'секрет' }], variants: ['секрет'], later: [{ who: 'x', text: 'секрет', at: 1 }], context: ['секрет'], quote: { text: 'секрет' }, note: 'секрет', ask: { seen: 'секрет' } };
  Object.assign(state.drafts, { 1: { ...own, chatId: 'x', title: 'Обід' }, 2: { ...own, chatId: 'x', title: 'Кадри' }, 3: { ...own, chatId: 'c1', title: 'Стара назва' }, 4: { ...own, chatId: 'x', title: 'Кадри', from: 'ai', project: 'soroka' }, 5: { ...own, chatId: 'x', title: 'Кадри', from: 'ai', kept: true },
    6: { ...own, chatId: 'x', title: 'Обід', from: 'ai', project: 'Claude', take: { files: ['секрет.ts'], branch: 'секрет' } } }); // an answer Soroka prepared: for the user alone, no agent reads it
  h.listed = ['Кадри', 'Олена'];
  const got = await new Promise<any>(r => request('GET', '/drafts').on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  h.listed = [];
  expect(got).toEqual({ 1: { status: 'pending', at: 1, title: 'Обід', text: 'мій текст' }, 2: { status: 'pending', at: 1, title: 'Кадри', text: '' }, 3: { status: 'pending', at: 1, title: 'Олена', text: '' },
    4: { status: 'pending', at: 1, title: 'Кадри', text: 'мій текст', project: 'soroka' }, 5: { status: 'pending', at: 1, title: 'Кадри', text: '' },
    6: { status: 'pending', at: 1, title: 'Обід', text: '', project: 'Claude' } });
  for (const n of Object.keys(state.drafts)) delete state.drafts[n];
});
// Teams' own notes chat may hold passwords: an agent does not read it, by its name or its key
test('the user\'s chat with themselves: not read, not summed up, its last words not in the lists', async () => {
  const get = (path: string) => new Promise<any>(r => request('GET', path).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, body: JSON.parse(b) })); }));
  h.type = 'self'; h.preview = 'пароль 123';
  const all = [await get('/messages?chat=%D0%9E'), await get('/summary?chat=%D0%9E'), await get('/chats'), await get('/unread')];
  h.type = 'direct';
  expect(all.map(r => r.status)).toEqual([403, 403, 200, 200]);
  expect(JSON.stringify(all)).not.toContain('пароль 123');
  expect((await get('/chats')).body[0].preview).toBe('пароль 123');
  h.preview = '';
});
test('GET /messages by a title others have too: the newest one\'s, and the others named by their keys; no author\'s id in it', async () => {
  const get = (chat: string) => new Promise<any>(r => request('GET', `/messages?chat=${encodeURIComponent(chat)}`).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  const tw = await import('../src/teamsWindow');
  vi.mocked(tw.readHistory).mockResolvedValue({ msgs: [{ id: '1', author: 'Олена', from: '8:orgid:1', mine: false, text: 'так' }] } as never);
  h.twins = [{ id: 'c2', title: 'Олена', time: 'Вчора', type: 'group' }];
  expect(await get('Олена')).toEqual({ chat: 'Олена', others: ['chat:c2 (last message Вчора)'], messages: [{ id: '1', author: 'Олена', mine: false, text: 'так' }] });
  expect((await get('chat:c1')).others, 'named by its key: that one').toBeUndefined();
  h.twins = [];
});
// Another user's program may hold the port while Soroka is not running, and catch a signed request
test('the signature covers the body; one caught before this start, or used already, is not taken; GET /ping is signed and says nothing', async () => {
  const got = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r([res.statusCode, b, !!res.headers['x-sig']])); }));
  h.drafts.length = 0;
  expect((await got(request('POST', '/draft', { chat: 'Олена', text: 'підмінено' }, { signed: { chat: 'Олена', text: 'Так' } })))[0]).toBe(401);
  expect((await got(request('GET', '/ping', undefined, { ts: String(started - 5000) })))[0]).toBe(401);
  const nonce = 'ab'.repeat(16);
  expect([await got(request('GET', '/ping', undefined, { nonce })), (await got(request('GET', '/ping', undefined, { nonce })))[0]]).toEqual([[200, '{}', true], 401]);
  expect(await got(request('POST', '/draft', { chat: 'Олена', text: 'x'.repeat(70_000) }))).toEqual([413, '{"error":"body too large"}', true]);
  expect(h.drafts).toEqual([]);
});
test('an agent\'s text goes as it is shown: nothing in it that is not drawn, none of it pushed out of sight; its note is one short line beside the chat\'s name', async () => {
  const tags = [...'зайве'].map(() => '\u{E0041}').join('');
  h.drafts.length = 0; h.confirm.length = 0;
  await say('/draft', { chat: 'Олена', text: `Так\u200b${tags}\u3164 👨‍👩‍👧 ❤️\n\n\n\n\n\nбезпечно`, note: `Олександр\n\nСавич ${'x'.repeat(300)}`, project: 'soroka' });
  expect(h.drafts[0]).toMatchObject({ title: 'Олена', to: t('agent.toOne', { title: 'Олена' }), text: 'Так 👨‍👩‍👧 ❤️\n\n\nбезпечно' });
  expect(h.drafts[0].note).toMatch(/^Олександр Савич x{83,85}…$/);
  expect((await say('/draft', { chat: 'Олена', text: `\u200b${tags}`, project: 'soroka' })).status, 'nothing to see is nothing').toBe(400);
  h.twins = [{ id: 'c2', title: 'Олена', time: 'Вчора', type: 'group' }];
  await say('/send', { chat: 'Олена', text: `Так\u00a0${tags}ні` });
  h.twins = [];
  expect(h.confirm, 'the whole destination over the text, and which of the chats titled so').toEqual([['Олена', `${t('agent.toOne', { title: 'Олена' })}\n${t('agent.sameTitle', { n: '2', time: '10:42' })}\n\n🤖 Так ні`]]);
});
test('a short name that is a whole title of one chat and a part of another\'s: the user is told of the other', async () => {
  h.twins = [{ id: 'c2', title: 'Приклад Олена', time: 'Вчора', type: 'direct' }]; h.drafts.length = 0;
  await say('/draft', { chat: 'Олена', text: 'Так', project: 'soroka' });
  await say('/draft', { chat: 'chat:c1', text: 'Так', project: 'soroka' });
  h.twins = [];
  expect(h.drafts.map(d => d.alike)).toEqual([t('agent.nearTitle', { titles: '«Приклад Олена»' }), undefined]);
});
test('GET /posts and /post: the parameters, an empty one is none; an error with its status; nothing with the access off', async () => {
  const get = (path: string) => new Promise<any>(r => request('GET', path).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
  const q = encodeURIComponent, key = 'post:19:ch@thread.tacv2/1000';
  expect(await get(`/posts?channel=${q('Загальний')}&query=${q('каса 3')}&days=2&n=5&via=mcp`)).toEqual({ status: 200, channels: [], skipped: 0 });
  await get('/posts?channel=&query=&days=&via=mcp');
  await get('/posts?days=-1&n=900&via=mcp');
  expect(await get(`/post?post=${q(key)}&n=900&via=mcp`)).toMatchObject({ status: 200, channel: 'Команда · Загальний' });
  await get(`/post?post=${q(key)}&via=mcp`);
  expect(h.channels).toEqual([{ channel: 'Загальний', query: 'каса 3', days: 2, n: 5 }, { channel: undefined, query: undefined, days: undefined, n: 20 },
    { channel: undefined, query: undefined, days: undefined, n: 50 }, [key, 200], [key, 50]]);
  h.channels.length = 0;
  expect(await get('/post?via=mcp')).toMatchObject({ status: 400 });
  h.refuse = Object.assign(new Error('ambiguous'), { status: 409 });
  expect(await get('/posts?via=mcp')).toEqual({ status: 409, error: 'ambiguous' });
  h.refuse = null;
  const { settings } = await import('../src/base');
  settings.agentAccess = false;
  h.channels.length = 0;
  expect([(await get('/posts?via=mcp')).status, (await get(`/post?post=${q(key)}&via=mcp`)).status, h.channels]).toEqual([403, 403, []]);
  settings.agentAccess = true;
});

// `--watch-post` asks every 15 s for hours: in a call it must not bring the chats page back
test('GET /post-news: what is new; Teams not ready: nothing yet, nothing woken for it; nothing with the access off', async () => {
  const get = (path: string) => new Promise<any>(r => request('GET', path).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
  const key = 'post:19:ch@thread.tacv2/1000', path = `/post-news?post=${encodeURIComponent(key)}&via=mcp`, none = { status: 200, channel: '', total: 0, messages: [] };
  h.channels.length = h.back = 0;
  expect(await get(path)).toMatchObject({ status: 200, channel: 'Команда · Загальний' });
  h.status = 'call';
  expect(await get(path)).toEqual(none);
  h.status = 'ready';
  expect(await get(`${path}&since=1766000000000&told=x`)).toMatchObject({ status: 200 });
  expect([h.channels, h.back]).toEqual([[['news', key, { since: undefined, told: undefined }], ['news', key, { since: 1766000000000, told: undefined }]], 0]);
  h.status = 'login'; // for hours, maybe: the command must end and say why, not «nothing new»
  expect(await get(path)).toMatchObject({ status: 503, error: 'teams is not ready: login' });
  h.status = 'ready';
  expect(await get('/post-news?via=mcp')).toMatchObject({ status: 400 });
  const { settings } = await import('../src/base');
  settings.agentAccess = false;
  expect((await get(path)).status).toBe(403);
  settings.agentAccess = true;
});

// The agent may hold many posts' keys now (read_channel): the card says whose post it answers and where, whatever note the agent gives
test('POST /draft for a post: the card has the channel, the agent\'s note beside it, and the post\'s first words with its author', async () => {
  const draft = (over: object = {}) => new Promise(r => request('POST', '/draft?via=mcp', { chat: 'post:19:pos@thread.tacv2/1766000000000', text: 'Ок', project: 'soroka', ...over }).on('response', res => { res.resume(); res.on('end', r); }));
  h.newer = []; h.drafts.length = 0;
  h.post = [{ id: '1766000000000', author: 'Олена Приклад', mine: false, subject: 'Каса 3', text: `Повернення не йде ${'x'.repeat(300)}` }, { id: '1766000000001', author: 'Іван', mine: false, text: 'дивлюсь' }];
  await draft();
  await draft({ note: 'про повернення' });
  const [a, b] = h.drafts, thread = t('drafts.thread', { title: 'POS 2.0 · General' });
  expect([a.to, a.note, b.to, b.note]).toEqual([thread, '', thread, 'про повернення']);
  expect(a.last).toMatch(/^Олена Приклад: Каса 3 — Повернення не йде x+…$/);
  expect(a.last.length).toBeLessThan(240);
  h.post = [{ id: '1766000000000', author: 'Чуже ім’я', mine: true, text: 'моє' }];
  await draft();
  h.post = null; // the thread cannot be read now: the card comes all the same
  await draft();
  expect(h.drafts.slice(2).map(d => d.last)).toEqual([`${t('nest.you')}: моє`, '']);
});

// An agent searches all the chats (chatSearch.ts)
test('GET /search: the parameters within their limits; no query and a refusal with their status; nothing with the access off', async () => {
  const get = (path: string) => new Promise<any>(r => request('GET', path).on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
  const q = encodeURIComponent;
  h.channels.length = h.back = 0;
  expect(await get(`/search?query=${q('повернен|возврат чек')}&days=7&chat=${q('каси')}&n=5&around=2&via=mcp`)).toEqual({ status: 200, chats: 2, total: 0, skipped: 0, talks: [] });
  await get('/search?query=x&days=&chat=&n=&around=&via=mcp');
  await get('/search?query=x&days=-1&n=900&around=900&via=mcp');
  expect([h.channels, h.back]).toEqual([[{ query: 'повернен|возврат чек', days: 7, chat: 'каси', n: 5, around: 2 }, { query: 'x', days: undefined, chat: undefined, n: 10, around: 5 },
    { query: 'x', days: undefined, chat: undefined, n: 30, around: 20 }], 3]); // during a call the chats load for it, as for the other reads
  h.channels.length = 0;
  expect([(await get('/search?query=&via=mcp')).status, h.channels]).toEqual([400, []]);
  h.refuse = Object.assign(new Error('hidden'), { status: 403 });
  expect(await get('/search?query=x&via=mcp')).toEqual({ status: 403, error: 'hidden' });
  h.refuse = null;
  const { settings } = await import('../src/base');
  settings.agentAccess = false;
  h.channels.length = 0;
  expect([(await get('/search?query=x&via=mcp')).status, h.channels]).toEqual([403, []]);
  settings.agentAccess = true;
});

// 2026-12-26: «чтобы не оказалось что ответ попадет не тому»: a chat to write into is never picked of several with one title
test('what writes into a chat asks for the one chat, what reads takes the newest of a title; POST /send goes without opening the chat', async () => {
  const answer = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r(JSON.parse(b))); }));
  h.found.length = h.sent.length = 0; h.go = true;
  expect(await answer(request('POST', '/send', { chat: 'Олена', text: 'Так' }))).toEqual({ chat: 'Олена', sent: '🤖 Так' });
  expect(h.sent).toEqual(['c1']);
  await answer(request('POST', '/draft', { chat: 'chat:c1', text: 'Так' }));
  await answer(request('POST', '/ask', { chat: 'Олена', question: 'Так?', project: 'p' }));
  await answer(request('POST', '/send-gif', { chat: 'Олена', query: 'так' }));
  expect(h.found).toEqual([['Олена', true], ['chat:c1', true], ['Олена', true], ['Олена', true]]);
  h.found.length = 0;
  await answer(request('GET', '/messages?chat=%D0%9E&n=5'));
  expect(h.found).toEqual([['О', false]]);
});

// the card goes the same way whether the message went or not: the one who pressed «Send» on it hears of a failure too
test('POST /send: turned down on the card, nothing goes; failed after the yes, the user gets a card and the agent the error', async () => {
  const answer = (req: http.ClientRequest) => new Promise<any>(r => req.on('response', res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => r({ status: res.statusCode, ...JSON.parse(b) })); }));
  const send = () => answer(request('POST', '/send', { chat: 'Олена', text: 'Так' }));
  h.sent.length = h.failed.length = 0; h.go = false;
  expect([(await send()).status, h.sent, h.failed]).toEqual([403, [], []]);
  h.go = true; h.sendErr = new Error('no chat');
  const r = await send(); h.sendErr = null;
  expect([r.status, r.error, h.sent, h.failed]).toEqual([500, 'no chat', [], ['Олена: no chat']]);
});

// The review of 2026-12-27: what the user reads in the question, and what is left when it does not end in a plain yes or no
test('the question names the post it answers, and which of the chats titled alike', async () => {
  h.may = true; h.newer = [];
  const key = 'post:19:pos@thread.tacv2/1766000000000', ask = async (over: object = {}) => (await told(over)).ask.message.split('\n\n')[0];
  h.post = [{ id: '1766000000000', author: 'Марко Тест', mine: false, subject: 'Каса 3', text: 'Не друкує\n\nчек' }];
  expect(await ask({ chat: key })).toBe(`${t('agent.sendAsk', { where: t('drafts.thread', { title: 'POS 2.0 · General' }) })}\n${t('agent.underPost', { said: 'Марко Тест: Каса 3 — Не друкує чек' })}`);
  h.post[0].author = 'Прихований';
  expect(await ask({ chat: key }), 'not the words of one on «Не в ШІ»').toBe(`${t('agent.sendAsk', { where: t('drafts.thread', { title: 'POS 2.0 · General' }) })}\n${t('agent.underPost', { said: 'Прихований' })}`);
  h.post = null;
  expect(await ask()).not.toContain('10:42');
  h.twins = [{ id: 'c2', title: 'Олена', time: 'Вчора', type: 'group' }];
  expect(await ask()).toBe(`${t('agent.sendAsk', { where: t('agent.toOne', { title: 'Олена' }) })}\n${t('agent.sameTitle', { n: '2', time: '10:42' })}`);
  h.drafts.length = 0;
  await say('/draft', { chat: 'Олена', text: 'Готово', project: 'soroka' });
  expect(h.drafts, 'on its card too').toEqual([expect.objectContaining({ alike: t('agent.sameTitle', { n: '2', time: '10:42' }) })]);
  h.twins = [];
});
test('a question nobody answers becomes a card in 10 minutes, and a late yes sends nothing; answered, no card after it', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    h.sent.length = h.drafts.length = h.cards.length = 0;
    const { ask } = await told();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect([h.drafts.length, h.cards.length]).toEqual([1, 1]);
    expect([(await say('/draft-answer', { ask: ask.id, answer: 'accept' })).status, h.sent]).toEqual([404, []]);
    const next = (await told()).ask;
    await say('/draft-answer', { ask: next.id, answer: 'decline' });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.drafts.length).toBe(2);
  } finally { vi.useRealTimers(); }
});
test('the answer is taken while Teams loads: the card says how it went, the user\'s yes is not lost', async () => {
  const { ask } = await told();
  h.status = 'loading'; h.sent.length = 0;
  expect(await say('/draft-answer', { ask: ask.id, answer: 'accept' })).toEqual({ status: 200, sent: true });
  h.status = 'ready';
});
test('held after the yes by what came meanwhile: the agent gets the news, the card its toast; a hidden person\'s words stay with the user', async () => {
  const answer = async (later: object[]) => { const { ask } = await told(); h.given.length = h.cards.length = 0;
    h.sendErr = Object.assign(new Error('new'), { held: true, later });
    const got = await say('/draft-answer', { ask: ask.id, answer: 'accept' }); h.sendErr = null; return [got, h.cards.length, h.given.slice()]; };
  const news = { who: 'Олена', text: 'Вже не треба', at: 1200 };
  expect(await answer([news])).toEqual([{ status: 200, draft: '7', later: [news] }, 1, ['c1 1200']]);
  expect(await answer([news, { who: 'Прихований', text: 'секрет', at: 1400 }])).toEqual([{ status: 200, draft: '7', why: 'hidden', later: [news] }, 1, []]);
});
test('Teams did not confirm: said as not sure, not as not sent; the message, once in the chat, is news to a second try; with the day\'s leave a failed card too', async () => {
  const unsure = () => Object.assign(new Error('look'), { unsure: true });
  const { ask } = await told();
  h.given.length = 0; h.sendErr = unsure();
  expect(await say('/draft-answer', { ask: ask.id, answer: 'accept' })).toEqual({ status: 200, draft: '7', why: 'unsure', error: 'look' });
  expect(h.given).toEqual(['first c1 1000']);
  h.autoSend = [{ chatId: 'c1', title: 'Олена', project: 'soroka', agent: HERE, until: Date.now() + 3_600_000, sent: [] }];
  h.given.length = h.drafts.length = h.failed.length = 0; h.sendErr = unsure();
  expect(await told({ agent: HERE })).toEqual({ status: 200, draft: '7', why: 'unsure', error: 'look' });
  expect([h.drafts.length, h.failed, h.given]).toEqual([1, ['7: look'], ['first c1 1000']]);
  h.sendErr = new Error('no chat');
  expect(await told({ agent: HERE })).toEqual({ status: 200, draft: '7', why: 'failed', error: 'no chat' });
  h.sendErr = null; h.autoSend = [];
});
