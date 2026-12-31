// "Takes questions itself" (src/takes.ts): which personal messages and which posts of the chosen channels start a look into the code, how many, when, and what card comes of it.
// The clock and the neighbours are stood in; the rules, the filters and «what came after» are the real ones.
import os from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Look } from '../src/takeLook';
import type { ChatLine } from '../src/handoff';

type M = { id: string; author: string; mine: boolean; text: string; from?: string; images?: string[]; subject?: string };
type Talk = { title: string; type: string; kind?: string; msgs: M[] };
const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>, state: {} as any, saved: 0, disk: '', logs: [] as string[],
  talks: {} as Record<string, Talk>, posts: {} as Record<string, Record<string, M[]>>, places: {} as Record<string, string>, newest: {} as Record<string, number>, reads: [] as string[], lag: '', storeOff: false, known: ['8:olena', '8:marko', '8:iryna'] as string[] | null,
  status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true,
  asked: [] as { system: string; prompt: string; key: string; auto?: boolean }[], says: (_p: string): string => 'code',
  looks: [] as { title: string; lines: ChatLine[]; pictures: number; second: boolean; signal: AbortSignal }[], look: async (_s: AbortSignal): Promise<Partial<Look>> => ({}),
  drafts: {} as Record<string, any>, shown: [] as string[], sent: 0, sending: '',
}));
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleState: () => h.idle }, dialog: {} }));
vi.mock('../src/base', () => ({ settings: h.settings, state: h.state, saveState: () => { h.saved++; h.disk = JSON.stringify(h.state.takes); }, errorText: (e: Error) => e.message, waiting: () => Object.entries(h.drafts).filter(([, d]) => d.status === 'pending'), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); } }));
vi.mock('../src/store', () => ({
  chats: async () => (h.storeOff ? null : Object.entries(h.talks).map(([id, { title, type, kind, msgs }]) => {
    const m = msgs.at(-1)!;
    return { id, title, type, preview: m.text, time: '12:00', unread: !m.mine, mention: false, lastId: m.id, lastAt: Number(m.id), lastMine: m.mine, lastAuthor: m.author, lastFrom: m.from, lastKind: kind ?? 'RichText/Html', lastText: m.text };
  })),
  history: async (c: { id: string }, n: number, { since = 0 } = {}) => (h.storeOff ? null : { msgs: h.talks[c.id].msgs.filter(m => Number(m.id) >= since && m.id !== h.lag).slice(-n) }),
  known: async (ids: string[]) => h.known && new Set(ids.filter(id => h.known!.includes(id))),
  places: () => h.places, newest: (id: string) => h.newest[id] ?? 0,
  channelThreads: async (ids: string[], since: number) => { h.reads.push(...ids); return h.storeOff ? null : { read: Object.fromEntries(ids.map(id => [id, { ends: [],
    threads: Object.entries(h.posts[id] ?? {}).map(([root, msgs]) => ({ root, msgs: msgs.map(full) })).filter(x => x.msgs.some(m => m.at >= since)) }])), skipped: [] }; },
  thread: async (conv: string, mid: string) => (h.storeOff ? null : (h.posts[conv]?.[mid] ?? []).map(full)),
  postThread: async (conv: string, mid: string) => (h.storeOff ? null : (h.posts[conv]?.[mid] ?? []).map(full)),
}));
const full = (m: M) => ({ images: [], ...m, at: Number(m.id) });
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => h.quiet, screenBusy: () => h.full }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, callHere: async () => h.call }));
vi.mock('../src/aiuse', () => ({ get aiInfo() { return [{ id: 'claude', ready: h.claude }, { id: 'codex', ready: true }]; }, when: (id: string) => new Date(Number(id)).toTimeString().slice(0, 5),
  askAi: async (r: { system: string; prompt: string }, key: string, _s: AbortSignal, auto?: boolean) => { h.asked.push({ ...r, key, auto }); return h.says(r.prompt); } }));
vi.mock('../src/takeLook', () => ({ lookInto: async (q: any, signal: AbortSignal) => { h.looks.push({ ...q, signal }); return { answer: 'Так задумано.', files: ['kasa/price.ts:42'], branch: 'master', adds: true, why: '', ...(await h.look(signal)) }; } }));
vi.mock('../src/drafts', () => ({ addDraft: (d: object) => { const n = String(Object.keys(h.drafts).length + 1); h.drafts[n] = { status: 'pending', at: Date.now(), ...d }; return n; }, draftsChanged: () => {}, isSending: (n: string) => h.sending === n, agentCard: (n: string) => { h.shown.push(n); }, sendDraft: () => { h.sent++; } }));
vi.mock('../src/sendDirect', () => ({ sendTo: () => { h.sent++; }, sendDirect: () => { h.sent++; } }));

const MIN = 60_000, NOON = Date.parse('2026-12-31T12:00:00'); // a Thursday
const now = (min = 0) => vi.setSystemTime(NOON + min * MIN);
let takes: typeof import('../src/takes');
const restart = async () => { vi.resetModules(); takes = await import('../src/takes'); }; // what is kept in memory is gone, state.json stays
let last = 0;
// A message `ago` minutes old in a one-on-one of that name; two at one moment have different ids, as in Teams
function say(id: string, text: string, ago = 1, more: Partial<M & Omit<Talk, 'msgs'>> = {}) {
  const { title = { olena: 'Олена Приклад', marko: 'Марко Тест', iryna: 'Ірина Зразок' }[id] ?? 'Петро Тест', type = 'direct', kind, ...m } = more;
  const talk = (h.talks[id] ??= { title, type, msgs: [] });
  talk.kind = kind;
  last = Math.max(last + 1, Date.now() - ago * MIN);
  talk.msgs.push({ id: String(last), author: m.mine ? 'Іван Петренко' : talk.title, from: m.mine ? '8:me' : `8:${id}`, mine: false, text, ...m });
  return String(last);
}
const Q = 'Чому в чеку повернення ціна 0 грн?', CH = '19:kasa@thread.tacv2';
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  now();
  Object.assign(h.settings, { takeDirect: true, takeChannels: [], takePerDay: '10', aiOff: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', triage: false, takenText: '', projectDir: os.tmpdir(), presenceDays: [1, 2, 3, 4, 5] });
  Object.assign(h.state, { aiKept: {}, takes: { on: { direct: NOON - 180 * MIN }, items: [] } });
  Object.assign(h, { talks: {}, posts: {}, places: { [CH]: 'Команда каси' }, newest: {}, sending: '', lag: '', storeOff: false, known: ['8:me', '8:olena', '8:marko', '8:iryna', '8:petro'], status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true, says: () => 'code', look: async () => ({}), drafts: {}, sent: 0 });
  h.asked.length = h.reads.length = h.looks.length = h.shown.length = h.logs.length = last = 0;
  h.state.drafts = h.drafts;
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  expect(h.sent, 'nothing goes to a chat without a click').toBe(0);
  expect(h.logs.join('\n') + JSON.stringify(h.state.takes), 'counts and ids alone').not.toMatch(/Олена|Марко|Ірина|Петро|Іван|Команда|чек|ціна|задумано/i);
});
const looked = () => h.looks.length, cards = () => Object.values(h.drafts);

test('a question brings one look and one card, in the corner; nothing is asked or looked into twice', async () => {
  say('olena', 'Дякую за вчора', 200);
  const own = say('olena', 'Прошу', 199, { mine: true });
  const mid = say('olena', Q, 2, { images: ['x'] });
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect(h.asked).toMatchObject([{ key: 'triageModel', auto: true }]); // on its own: an AI without tools; «ШІ позначає…» is off
  expect(h.asked[0].prompt).toMatch(/<<< \w{16}\nChat: Олена Приклад[\s\S]*Me: Прошу\nОлена Приклад: Чому в чеку/);
  expect(h.looks).toMatchObject([{ title: 'Олена Приклад', pictures: 1, second: false }]);
  expect(h.looks[0].lines).toEqual([{ author: 'Олена Приклад', mine: false, time: '11:58', text: Q, images: [''] }]); // the talk it belongs to, not this morning's
  expect(cards()).toEqual([expect.objectContaining({ chatId: 'olena', title: 'Олена Приклад', to: expect.stringContaining('Олена Приклад'), last: Q, text: 'Так задумано.', kind: 'request', from: 'ai', project: 'Claude', preview: Q, since: Number(mid),
    take: { files: ['kasa/price.ts:42'], branch: 'master', pictures: 1 } })]);
  expect(cards()[0]).not.toHaveProperty('direct'); // no leave for the day out of it
  expect(cards()[0]).not.toHaveProperty('later');
  expect([h.shown, takes.takenToday(), Number(own) < Number(mid)]).toEqual([['1'], 1, true]);
  expect(h.logs.filter(l => l.startsWith('takes: '))).toHaveLength(2); // sorted, looked into
});

const NOT: [string, () => void][] = [
  ['written before the setting was on', () => { say('olena', Q, 5); h.state.takes.on.direct = NOON - 4 * MIN; }],
  ['31 minutes old', () => { say('olena', Q, 31); }],
  ['a group', () => { say('olena', Q, 1, { type: 'group' }); }],
  ['a meeting', () => { say('olena', Q, 1, { type: 'meeting' }); }],
  ['the user\'s own chat', () => { say('olena', Q, 1, { type: 'self' }); }],
  ['answered by the user already', () => { say('olena', Q, 2); say('olena', 'Гляну', 1, { mine: true }); }],
  ['a person on «Не в ШІ»', () => { say('olena', Q); h.settings.aiSkip = 'Олена'; }],
  ['a chat of that name, its author written another way', () => { say('olena', Q, 1, { author: 'O. Pryklad' }); h.settings.aiSkip = 'Олена'; }],
  ['such a person in a chat named another way', () => { say('olena', Q, 1, { title: 'Каса 5', author: 'Олена Приклад' }); h.settings.aiSkip = 'Олена'; }],
  ['a person muted in the notifications', () => { say('olena', Q); h.settings.muteFrom = 'Олена'; }],
  ['a person not among «Лише від»', () => { say('olena', Q); h.settings.onlyFrom = 'Марко'; }],
  ['somebody from outside', () => { say('olena', Q); h.known = ['8:marko']; }],
  ['the people could not be read', () => { say('olena', Q); h.known = null; }],
  ['an author Teams does not name', () => { say('olena', Q, 1, { from: undefined }); }],
  ['Teams\' own note', () => { say('olena', 'Дзвінок завершено', 1, { kind: 'Event/Call' }); }],
  ['no local data', () => { say('olena', Q); h.storeOff = true; }],
];
test.each(NOT)('not taken, and no AI sees it: %s', async (_what, set) => {
  set();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('not taken: a chat the user handed over with «↗»', async () => {
  (await import('../src/later')).handed('chat:olena');
  say('olena', Q);
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([0, 0]);
});
test.each(['no', 'fyi', '', 'It is code, but I am not sure'])('sorted as something else (%j): once, and no look', async says => {
  h.says = () => says;
  say('olena', 'Скинь, будь ласка, доступ');
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([1, 0]);
});
test('an AI that does not answer: no look, not asked again, the next message is', async () => {
  h.says = () => { throw new Error('limit'); };
  say('olena', Q);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([1, 0]);
  h.says = () => 'code';
  say('marko', Q);
  await takes.takeQuestions();
  expect(looked()).toBe(1);
});

test('three messages in a row and one more during the look: one look, one card, and the one more is on it, so the send waits for it', async () => {
  say('olena', 'Привіт', 3); say('olena', 'Є питання', 2.9);
  const mid = say('olena', Q, 2.8);
  h.look = async () => { say('olena', 'Це каса 3', 0); return {}; };
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), cards().length]).toEqual([1, 1, 1]);
  expect(cards()[0]).toMatchObject({ last: `Привіт\nЄ питання\n${Q}`, since: Number(mid), later: [{ who: 'Олена Приклад', text: 'Це каса 3' }] });
  h.look = async () => ({});
  now(3);
  say('olena', 'А чому округлення вниз?');
  await takes.takeQuestions();
  expect([looked(), cards().length, cards()[1]?.last]).toEqual([2, 2, 'А чому округлення вниз?']); // a new question starts anew
});
test('the words asked long ago are not on the card, and a long question is cut', async () => {
  say('olena', 'Старе без відповіді', 100);
  say('olena', 'ю'.repeat(900), 1);
  await takes.takeQuestions();
  expect(cards()[0].last).toMatch(/^ю+…$/);
  expect(cards()[0].last.length).toBeLessThan(500);
});
test.each<[string, () => Promise<Partial<Look>>]>([
  ['the user answered meanwhile', async () => { say('olena', 'Гляну', 0, { mine: true }); return {}; }],
  ['the user gave it to the agent meanwhile', async () => { (await import('../src/later')).handed('chat:olena'); return {}; }],
  ['the code does not tell', async () => ({ answer: '', why: 'none' })],
  ['the look failed: past the plan\'s limit, signed out, cut at 5 minutes', async () => ({ answer: '', files: [], why: 'failed' })],
])('no card: %s', async (_what, look) => {
  h.look = look;
  say('olena', Q);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([looked(), cards().length]).toEqual([1, 0]);
});
test('something like a password in the answer: a card without it', async () => {
  h.look = async () => ({ answer: '', why: 'password' });
  say('olena', Q);
  await takes.takeQuestions();
  expect(cards()).toMatchObject([{ text: '', take: { why: 'password' } }]);
});
test.each(['quiet', 'full'] as const)('the quiet hours or a full-screen app by the time the answer is there (%s): its card waits, as others do', async held => {
  h.look = async () => { h[held] = true; return {}; };
  say('olena', Q);
  await takes.takeQuestions();
  expect([cards()[0].hushed, h.shown]).toEqual([true, []]);
});

const HELD: [string, () => void, () => void][] = [
  ['in a call', () => { h.call = true; }, () => { h.call = false; }],
  ['while Teams is not connected', () => { h.status = 'call'; }, () => { h.status = 'ready'; }],
  ['with the user away', () => { h.idle = 'idle'; }, () => { h.idle = 'active'; }],
  ['in the quiet hours', () => { h.quiet = true; }, () => { h.quiet = false; }],
  ['without Claude Code signed in', () => { h.claude = false; }, () => { h.claude = true; }],
  ['on a day off', () => { h.settings.presenceDays = [6, 0]; }, () => { h.settings.presenceDays = [4]; }],
  ['with the projects folder gone', () => { h.settings.projectDir = `${os.tmpdir()}/no-such-folder-here`; }, () => { h.settings.projectDir = os.tmpdir(); }],
];
test.each(HELD)('%s nothing is sorted or looked into; after it, what is under an hour old', async (_when, hold, free) => {
  await takes.takeQuestions(); // at work until then
  hold();
  now(0.5);
  say('marko', Q, 0);
  now(20.5);
  say('olena', Q, 0);
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([0, 0]);
  now(61.4); // 40.9 minutes after hers, 60.9 after his
  free();
  await takes.takeQuestions();
  expect(cards().map(d => d.chatId)).toEqual(['olena']);
  now(62);
  say('iryna', Q, 31); // back at work the half hour counts again
  await takes.takeQuestions();
  expect(looked()).toBe(1);
});
test('after a restart half an hour counts, however long Soroka was gone', async () => {
  await takes.takeQuestions();
  say('olena', Q, -1); say('marko', Q, -3);
  now(32);
  await restart();
  await takes.takeQuestions();
  expect(cards().map(d => d.chatId)).toEqual(['marko']);
});
test('a call that begins during a look: that look goes to its end, the next question waits for the call\'s', async () => {
  h.look = async () => { h.call = true; await takes.takeQuestions(); return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect(cards().map(d => d.chatId)).toEqual(['olena']);
  h.call = false; h.look = async () => ({});
  now(50);
  await takes.takeQuestions();
  expect(cards().map(d => d.chatId)).toEqual(['olena', 'marko']);
  now(51);
  expect(takes.takenToday()).toBe(2);
});
test('back from a call while an old look still runs: the hour is not lost for what came in it', async () => {
  let done = () => {};
  h.look = () => new Promise(r => { done = () => r({}); });
  say('olena', Q);
  const first = takes.takeQuestions();
  await vi.waitFor(() => expect(looked()).toBe(1));
  h.call = true;
  now(1);
  say('marko', Q, 0);
  now(40);
  h.call = false;
  await takes.takeQuestions(); // the first look is not over: nothing is found yet
  expect(h.asked).toHaveLength(1);
  done(); await first;
  h.look = async () => ({});
  await takes.takeQuestions();
  expect(cards().map(d => d.chatId)).toEqual(['olena', 'marko']);
});

test('one look at a time: the second question waits for the first one\'s end', async () => {
  let now2 = 0, most = 0;
  h.look = async () => { most = Math.max(most, ++now2); await takes.takeQuestions(); now2--; return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect([looked(), most, cards().length]).toEqual([2, 1, 2]);
});
const item = (over: object) => ({ key: 'chat:x', place: 'direct', conv: 'x', mid: '1', at: NOON - 20 * MIN, from: '8:x', step: 'done', looked: NOON - 20 * MIN, ...over });
test.each<[string, object[], string]>([
  ['the day\'s number', Array.from({ length: 5 }, (_, i) => item({ conv: `x${i}`, from: `8:x${i}` })), 'day'],
  ['two an hour from one chat', [item({ conv: 'olena' }), item({ conv: 'olena' })], 'chat'],
  ['three a day from one person', [item({ from: '8:olena' }), item({ from: '8:olena' }), item({ from: '8:olena' })], 'person'],
])('over a limit no AI is asked: %s', async (_what, items, which) => {
  h.settings.takePerDay = '5';
  h.state.takes.items = items;
  say('olena', Q);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), h.logs.filter(l => l.includes(`limit (${which})`)).length]).toEqual([0, 0, 1]);
});
test('several questions found at once: the day\'s number holds for them too', async () => {
  h.settings.takePerDay = '5';
  h.state.takes.items = Array.from({ length: 4 }, (_, i) => item({ conv: `x${i}`, from: `8:x${i}` }));
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect([looked(), takes.takenToday()]).toEqual([1, 5]);
});
test('a restart in the middle of a look: it is not begun again', async () => {
  let cut = () => {};
  h.look = () => new Promise(() => { cut(); });
  say('olena', Q);
  const begun = new Promise<void>(r => { cut = r; });
  void takes.takeQuestions();
  await begun;
  h.state.takes = JSON.parse(h.disk); // as state.json has it
  await restart();
  h.look = async () => ({});
  await takes.takeQuestions();
  expect([looked(), cards().length, takes.takenToday()]).toEqual([1, 0, 1]);
});
test('what is older than a day is not kept', async () => {
  h.state.takes.items = [item({ at: NOON - 25 * 60 * MIN }), item({})];
  await takes.takeQuestions();
  expect(h.state.takes.items).toHaveLength(1);
});

test.each([['switched off', { takeDirect: false }], ['«Не використовувати ШІ»', { aiOff: true }]])('%s during a look: it is stopped, no card; on again, what came before is not taken', async (_what, off) => {
  h.look = async () => { Object.assign(h.settings, off); await takes.takeQuestions(); return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect([looked(), h.looks[0].signal.aborted, cards().length]).toEqual([1, true, 0]);
  Object.assign(h.settings, { takeDirect: true, aiOff: false });
  h.look = async () => ({});
  await takes.takeQuestions();
  expect(h.state.takes.on.direct).toBe(NOON);
  now(2);
  await takes.takeQuestions();
  expect([looked(), h.asked.length]).toEqual([1, 2]);
  say('iryna', Q);
  await takes.takeQuestions();
  expect(looked()).toBe(2);
});
test('switched off while the AI sorts: its «yes» starts nothing, later neither', async () => {
  h.says = () => { h.settings.takeDirect = false; void takes.takeQuestions(); return 'code'; };
  say('olena', Q);
  await takes.takeQuestions();
  h.settings.takeDirect = true;
  now(1);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([1, 0]);
});
test.each<[string, () => unknown]>([
  ['answered by the user', () => say('marko', 'Гляну', 0, { mine: true })],
  ['given to the agent', async () => (await import('../src/later')).handed('chat:marko')],
  ['put on «Не в ШІ»', () => { h.settings.aiSkip = 'Марко'; }],
])('while it waited for another\'s look the second question was %s: no look', async (_what, change) => {
  h.look = async () => { await change(); return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), cards().map(d => d.chatId)]).toEqual([2, 1, ['olena']]);
});
test('what the second one adds while it waits is in its look, with no question of its own', async () => {
  h.look = async () => { h.look = async () => ({}); say('marko', 'Це каса 3', 0); return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), cards()[1].last]).toEqual([2, 2, `${Q}\nЦе каса 3`]);
});
test('held by a call for over an hour, the question that waited is too old', async () => {
  h.look = async () => { h.call = true; return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  h.call = false;
  now(61);
  await takes.takeQuestions();
  expect([h.asked.length, looked()]).toEqual([2, 1]);
});
test('a look of five minutes is not an absence: after it half an hour counts, as always', async () => {
  h.look = async () => { for (let m = 1; m <= 5; m++) { now(m); await takes.takeQuestions(); } h.lag = ''; return {}; };
  h.lag = say('marko', Q, 29); // its text comes only by the end of that look
  say('olena', Q);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([looked(), h.logs.filter(l => l.includes('at work again'))]).toEqual([1, []]);
});
test('off, nothing is read or kept', async () => {
  h.settings.takeDirect = false;
  h.state.takes = { on: {}, items: [] };
  say('olena', Q); post(Q);
  await takes.takeQuestions();
  expect([h.asked.length, h.saved, h.state.takes]).toEqual([0, h.saved, { on: {}, items: [] }]);
});
test('the chat list ahead of the messages: taken once the message itself is there', async () => {
  say('olena', 'Дякую за вчора', 200);
  h.lag = say('olena', Q);
  await takes.takeQuestions();
  expect(h.asked).toHaveLength(0);
  h.lag = '';
  await takes.takeQuestions();
  expect(cards()).toHaveLength(1);
});
test('how a card ended is in the log, with no name, and in the day\'s counts', () => {
  takes.takeEnded({}, 'changed');
  takes.takeEnded({ post: '1' }, 'sent'); takes.takeEnded({ post: '1' }, 'sent');
  expect(h.logs).toEqual([expect.stringMatching(/^takes: .*personal message.*changed; today changed 1$/), expect.stringMatching(/post.*sent; today sent 1$/), expect.stringMatching(/today sent 2$/)]);
});
test('off and on again is no absence', async () => {
  await takes.takeQuestions();
  h.settings.takeDirect = false;
  await takes.takeQuestions();
  now(30);
  h.settings.takeDirect = true;
  await takes.takeQuestions();
  expect(h.logs).toEqual([]);
});

// ---------- posts of the chosen channels: Soroka writes nothing there (afterEach has it), it prepares a card ----------
const OTHER = '19:sklad@thread.tacv2';
const PEOPLE: Record<string, string> = { olena: 'Олена Приклад', marko: 'Марко Тест', iryna: 'Ірина Зразок', petro: 'Петро Тест', me: 'Іван Петренко' };
const written = (who: string, text: string, ago: number, more: Partial<M>): M => {
  last = Math.max(last + 1, Date.now() - ago * MIN);
  return { id: String(last), author: PEOPLE[who], from: `8:${who}`, mine: who === 'me', text, ...more };
};
function post(text: string, ago = 0, who = 'olena', more: Partial<M> = {}, conv = CH) {
  const m = written(who, text, ago, more);
  (h.posts[conv] ??= {})[m.id] = [m];
  return m.id;
}
function reply(root: string, who: string, text: string, ago = 0, more: Partial<M> = {}) {
  const m = written(who, text, ago, more);
  h.posts[CH][root].push(m);
  return m.id;
}
const channels = (...ids: string[]) => { h.settings.takeChannels = ids.map(id => ({ id, title: { [CH]: 'Команда каси', [OTHER]: 'Команда складу' }[id] })); for (const id of ids) h.state.takes.on[id] ??= NOON - 180 * MIN; };
const only = (...ids: string[]) => { h.settings.takeDirect = false; delete h.state.takes.on.direct; channels(...ids); };
// The watcher's looks minute by minute: one more than 2 minutes after the last is an absence
const walk = async (from: number, to: number) => { for (let m = from; m <= to; m++) { now(m); await takes.takeQuestions(); } };
const LONG = 'Ціна береться з картки товару на момент продажу, а не з прайсу, тому після переоцінки вона в чеку повернення інша.';
const today = () => h.logs.at(-1)!.split('; today ')[1];

test('a post nobody answered: sorted at once, looked into 5 minutes later, one card for its thread', async () => {
  only(CH);
  const mid = post(Q, 0, 'olena', { subject: 'Повернення', images: ['x'] });
  await walk(0, 4);
  expect(h.asked).toMatchObject([{ key: 'triageModel', auto: true }]);
  expect(h.asked[0].system).toContain('a post of a work channel');
  expect(h.asked[0].prompt).toMatch(/<<< \w{16}\nChannel post in: Команда каси\nОлена Приклад: Повернення\s+Чому в чеку/);
  expect(looked()).toBe(0);
  await walk(5, 9);
  expect(h.looks).toMatchObject([{ title: 'Команда каси', pictures: 1, second: false }]);
  expect(h.looks[0].lines).toEqual([{ author: 'Олена Приклад', mine: false, time: '12:00', text: `Повернення\n\n${Q}`, images: [''] }]);
  expect(cards()).toEqual([{ status: 'pending', at: NOON + 5 * MIN, chatId: CH, post: mid, title: 'Команда каси', note: 'Команда каси', to: expect.stringMatching(/^Команда каси · ./), last: `Олена Приклад: Повернення — ${Q}`, text: 'Так задумано.', kind: 'request', from: 'ai',
    project: 'Claude', since: Number(mid), take: { files: ['kasa/price.ts:42'], branch: 'master', pictures: 1 } }]);
  expect([h.shown, h.asked.length, takes.takenToday()]).toEqual([['1'], 1, 1]);
});
test('what its author adds is in the look, and is no answer', async () => {
  only(CH);
  const mid = post('Привіт, є питання');
  now(1);
  const more = reply(mid, 'olena', LONG);
  await walk(1, 5);
  expect(h.asked[0].prompt).toContain(LONG);
  expect([h.looks[0].second, h.looks[0].lines.length, cards()[0].since]).toEqual([false, 2, Number(more)]);
});
test('the AI that sorts reads the author alone, not what others wrote under the post', async () => {
  only(CH);
  const mid = post(Q, 2);
  reply(mid, 'marko', 'Беру'); reply(mid, 'olena', 'Каса номер п\'ять');
  await walk(0, 0);
  expect(h.asked[0].prompt).toContain('Каса номер');
  expect(h.asked[0].prompt).not.toMatch(/Беру|Марко/);
});
test('over the limit a post is not even sorted', async () => {
  only(CH);
  h.state.takes.items = [1, 2].map(n => item({ key: `post:${CH}|${n}`, place: 'common', conv: CH, mid: String(n), from: `8:${n}` }));
  post(Q);
  await walk(0, 6);
  expect([h.asked.length, looked()]).toEqual([0, 0]);
  expect(h.logs.join('\n')).toContain('a post left, over the limit (chat)');
});
test('«Беру в роботу» by a colleague: no look, no card', async () => {
  only(CH);
  const mid = post(Q);
  now(1);
  reply(mid, 'marko', '👀 Беру в роботу');
  await walk(1, 45);
  expect([h.asked.length, looked(), cards().length]).toEqual([1, 0, 0]);
  expect(today()).toBe('seen 1, in 1, others 1');
});
test.each([[true, 1], [false, 0]])('a colleague answered: a look with their answer in it, and it adds something: %s', async (adds, n) => {
  only(CH);
  h.look = async () => ({ adds, ...(!adds && { answer: '' }) });
  const mid = post(Q);
  now(1);
  reply(mid, 'marko', 'Беру в роботу');
  await walk(1, 8);
  expect(looked()).toBe(0);
  now(9);
  const said = reply(mid, 'marko', LONG);
  reply(mid, 'marko', `${LONG} Ще раз.`); reply(mid, 'iryna', 'Дякую!');
  await walk(9, 12);
  expect(h.looks).toMatchObject([{ second: true, lines: [{ text: Q }, { author: 'Марко Тест', text: 'Беру в роботу' }, { text: LONG }, { text: `${LONG} Ще раз.` }, { author: 'Ірина Зразок' }] }]);
  expect(cards()).toHaveLength(n);
  if (n) expect(cards()[0].take).toEqual({ files: ['kasa/price.ts:42'], branch: 'master', adds: true, others: [{ who: 'Марко Тест', at: Number(said) }] });
  expect(today()).toBe(`seen 1, in 1, due 1, looks 1, others 1${n ? ', cards 1' : ''}`.replace('due 1, ', ''));
});

const NOT_POST: [string, () => void][] = [
  ['by the user', () => { post(Q, 1, 'me'); }],
  ['by a bot', () => { post(Q, 1, 'olena', { from: '28:bot', author: 'Помічник' }); }],
  ['by somebody from outside', () => { post(Q, 1, 'petro'); h.known = ['8:olena']; }],
  ['by an author Teams does not name', () => { post(Q, 1, 'olena', { from: undefined }); }],
  ['somebody from outside replied', () => { reply(post(Q, 2), 'petro', 'І в нас так', 1); h.known = ['8:olena']; }],
  ['the user replied', () => { reply(post(Q, 2), 'me', 'Гляну', 1); }],
  ['written before the channel was added', () => { post(Q, 5); h.state.takes.on[CH] = NOON - 4 * MIN; }],
  ['31 minutes old', () => { post(Q, 31); }],
  ['an old post with a new reply', () => { reply(post(Q, 90), 'marko', Q, 1); }],
  ['the post is gone, its replies are there', () => { const mid = post(Q, 2); reply(mid, 'marko', Q, 1); h.posts[CH][mid].shift(); }],
  ['its author on «Не в ШІ»', () => { post(Q, 1); h.settings.aiSkip = 'Олена'; }],
  ['who replied is on «Не в ШІ»', () => { reply(post(Q, 2), 'marko', 'Дивлюся', 1); h.settings.aiSkip = 'Марко'; }],
  ['its channel on «Не в ШІ»', () => { post(Q, 1); h.settings.aiSkip = 'каси'; }],
  ['its channel on «Не в ШІ» by the name it has now', () => { post(Q, 1); h.places[CH] = 'Команда · Приватне'; h.settings.aiSkip = 'приватне'; }],
  ['its author muted in the notifications', () => { post(Q, 1); h.settings.muteFrom = 'Олена'; }],
  ['its author not among «Лише від»', () => { post(Q, 1); h.settings.onlyFrom = 'Марко'; }],
  ['a picture alone', () => { post('', 1, 'olena', { images: ['x'] }); }],
  ['the people could not be read', () => { post(Q, 1); h.known = null; }],
  ['no local data', () => { post(Q, 1); h.storeOff = true; }],
  ['in a channel that is not chosen', () => { post(Q, 1, 'olena', {}, OTHER); }],
];
test.each(NOT_POST)('a post not taken, and no AI sees it: %s', async (_what, set) => {
  only(CH);
  set();
  await walk(0, 7);
  expect([h.asked.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('a post the user handed over with «↗» is the agent\'s', async () => {
  only(CH);
  (await import('../src/later')).handed(`post:${CH}/${post(Q)}`);
  await walk(0, 6);
  expect([h.asked.length, looked()]).toEqual([0, 0]);
});
test('a post sorted as something else: asked about once, not looked into', async () => {
  only(CH);
  h.says = () => 'no';
  post('Завтра реліз о 10');
  await walk(0, 7);
  expect([h.asked.length, looked(), today()]).toEqual([1, 0, 'seen 1']);
});
test.each<[string, (mid: string) => unknown]>([
  ['the user wrote there', mid => reply(mid, 'me', 'Гляну')],
  ['somebody from outside wrote there', mid => { h.known = ['8:olena', '8:me']; reply(mid, 'marko', LONG); }],
  ['a person on «Не в ШІ» wrote there', mid => { h.settings.aiSkip = 'Марко'; reply(mid, 'marko', LONG); }],
  ['its channel was put on «Не в ШІ»', () => { h.settings.aiSkip = 'каси'; }],
  ['it was handed over with «↗»', async mid => (await import('../src/later')).handed(`post:${CH}/${mid}`)],
  ['it was deleted', mid => { h.posts[CH][mid] = []; }],
  ['the day\'s number is reached', () => { h.settings.takePerDay = '5'; h.state.takes.items.push(...Array.from({ length: 5 }, (_, i) => item({ conv: `x${i}`, from: `8:x${i}` }))); }],
])('while it waits its 5 minutes %s: no look, not later either', async (_what, change) => {
  only(CH);
  const mid = post(Q);
  await walk(0, 2);
  await change(mid);
  await walk(3, 8);
  h.settings.aiSkip = '';
  await walk(9, 40);
  expect([h.asked.length, looked(), cards().length]).toEqual([1, 0, 0]);
});
test('a post not to be read for a while waits; for half an hour, it is left', async () => {
  only(CH);
  post(Q);
  await walk(0, 1);
  h.storeOff = true;
  await walk(2, 10);
  h.storeOff = false;
  await walk(11, 11);
  expect(looked()).toBe(1);
  now(12);
  post(Q);
  await walk(12, 12);
  h.storeOff = true;
  await walk(13, 43);
  h.storeOff = false;
  await walk(44, 45);
  expect(looked()).toBe(1);
});

test.each<[string, (mid: string) => unknown]>([
  ['the user wrote in the thread', mid => { reply(mid, 'me', 'Гляну'); }],
  ['the post was deleted', mid => { h.posts[CH][mid] = []; }],
  ['the user gave it to the agent', async mid => { (await import('../src/later')).handed(`post:${CH}/${mid}`); }],
  ['the code does not tell', () => ({ answer: '', why: 'none' })],
  ['the look failed', () => ({ answer: '', files: [], why: 'failed' })],
])('during the look or after it %s: no card, and it is counted', async (_what, look) => {
  only(CH);
  const mid = post(Q);
  h.look = async () => (await look(mid) ?? {}) as Partial<Look>;
  await walk(0, 9);
  expect([looked(), cards().length, today()]).toEqual([1, 0, 'seen 1, in 1, due 1, looks 1']);
});
test.each<[string, (mid: string) => unknown, object]>([
  ['its text was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], text: `${Q} І ПДВ?` }; }, { take: { why: 'written' } }],
  ['its subject was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], subject: 'Каса' }; }, { take: { why: 'written' } }],
  ['a colleague wrote', mid => { reply(mid, 'marko', 'Беру'); }, { later: [{ who: 'Марко Тест', text: 'Беру' }] }],
  ['the thread could not be read again', () => { h.storeOff = true; }, { text: 'Так задумано.' }],
  ['something like a password came out', () => ({ answer: '', why: 'password' }), { text: '', take: { why: 'password' } }],
])('during the look %s: the card says so', async (_what, look, card) => {
  only(CH);
  const mid = post(Q);
  h.look = async () => (await look(mid) ?? {}) as Partial<Look>;
  await walk(0, 5);
  expect(cards()).toMatchObject([card]);
});
test('the answer that was looked at was changed meanwhile: the card says so', async () => {
  only(CH);
  const mid = post(Q);
  reply(mid, 'marko', LONG);
  h.look = async () => { h.posts[CH][mid][1] = { ...h.posts[CH][mid][1], text: `${LONG} Виправив.` }; return {}; };
  await walk(0, 0);
  expect(cards()).toMatchObject([{ take: { why: 'written', adds: true } }]);
});
test('nothing changed: the card says nothing of it', async () => {
  only(CH);
  reply(post(Q), 'marko', LONG);
  await walk(0, 0);
  expect([cards()[0].take.why, cards()[0].later]).toEqual([undefined, undefined]);
});

test('a channel removed: its questions stop; added again, only what is written from then on is taken', async () => {
  only(CH, OTHER);
  post(Q); post(Q, 0, 'marko', {}, OTHER);
  await walk(0, 2);
  h.settings.takeChannels = (h.settings.takeChannels as object[]).slice(1);
  await walk(3, 6);
  expect(cards().map(d => d.chatId)).toEqual([OTHER]);
  expect(Object.keys(h.state.takes.on)).toEqual([OTHER]);
  h.settings.takeChannels = [{ id: CH, title: 'Команда каси' }];
  await walk(7, 12);
  expect(looked()).toBe(1);
  const mid = post(Q);
  await walk(13, 18);
  expect(cards().map(d => d.post).at(-1)).toBe(mid);
  expect(h.asked).toHaveLength(3);
});
test('a channel removed during a look into its post: stopped, no card; a look for another goes on', async () => {
  only(CH, OTHER);
  const drop = (id: string) => async () => { h.settings.takeChannels = (h.settings.takeChannels as { id: string }[]).filter(c => c.id !== id); await takes.takeQuestions(); return {}; };
  post(Q); post(Q, 0, 'marko', {}, OTHER);
  h.look = drop(CH);
  await walk(0, 6);
  expect([h.looks.map(l => l.signal.aborted), cards().map(d => d.chatId)]).toEqual([[true, false], [OTHER]]);
  only(CH, OTHER);
  post(Q); post(Q, 0, 'marko', {}, OTHER);
  h.look = drop(OTHER);
  await walk(7, 12);
  expect(cards().map(d => d.chatId)).toEqual([OTHER, CH]);
  expect(looked()).toBe(3);
});
test('a channel removed while the AI sorts its post: its «yes» starts nothing', async () => {
  channels(CH);
  h.says = () => { h.settings.takeChannels = []; void takes.takeQuestions(); return 'code'; };
  post(Q);
  await walk(0, 6);
  expect([h.asked.length, looked(), h.state.takes.items]).toEqual([1, 0, []]);
});
test('a channel removed while the AI sorts a post of another: its own are not sorted', async () => {
  only(CH, OTHER);
  h.says = () => { h.settings.takeChannels = (h.settings.takeChannels as object[]).slice(0, 1); void takes.takeQuestions(); return 'code'; };
  post(Q); post(Q, 0, 'marko', {}, OTHER);
  await walk(0, 0);
  expect(h.state.takes.items).toMatchObject([{ conv: CH, step: 'wait' }]);
  expect(h.asked).toHaveLength(1);
});
test('the switch of personal messages and the channels do not touch each other', async () => {
  only(CH);
  say('olena', Q); post(Q, 0, 'marko');
  await walk(0, 5);
  expect(cards().map(d => d.chatId)).toEqual([CH]);
  h.settings.takeChannels = []; h.settings.takeDirect = true;
  await walk(6, 6);
  say('iryna', Q, 0); post(Q);
  await walk(7, 13);
  expect(cards().map(d => d.chatId)).toEqual([CH, 'iryna']);
});

test('held by a call: posts of under an hour are taken up after it, one that waited longer is left', async () => {
  only(CH);
  post(Q, 1, 'marko');
  await walk(0, 0);
  h.call = true;
  now(20);
  const mid = post(Q);
  await walk(20, 60);
  expect([h.asked.length, looked()]).toEqual([1, 0]);
  h.call = false;
  await walk(61, 63);
  expect(cards().map(d => d.post)).toEqual([mid]);
});
test('a call that begins just before the look: the post waits for its end', async () => {
  only(CH);
  post(Q);
  await walk(0, 4);
  const { thread } = await import('../src/store');
  vi.spyOn(await import('../src/store'), 'thread').mockImplementationOnce(async (...a) => { h.call = true; return thread(...a); });
  await walk(5, 6);
  expect(looked()).toBe(0);
  h.call = false;
  await walk(7, 7);
  expect(looked()).toBe(1);
});
test('a restart while a post waits: it is not sorted again, its look comes in its time', async () => {
  only(CH);
  post(Q);
  await walk(0, 2);
  h.state.takes = JSON.parse(h.disk);
  await restart();
  await walk(3, 6);
  expect([h.asked.length, looked(), cards().length]).toEqual([1, 1, 1]);
});
test('a channel nobody wrote in since is not read; one Teams gives no time for is', async () => {
  only(CH, OTHER);
  h.newest = { [CH]: NOON - 31 * MIN };
  await walk(0, 0);
  expect(h.reads).toEqual([OTHER]);
  h.newest = { [CH]: NOON - 29 * MIN, [OTHER]: NOON - 170 * MIN };
  h.reads.length = 0;
  await walk(1, 1);
  expect(h.reads).toEqual([CH]);
});

test('the trial: a mark is due where nobody but the author wrote; an hour later the replies that were there by then, and came here late, are counted', async () => {
  only(CH);
  h.says = () => 'code';
  h.look = async () => ({ answer: '', why: 'none' });
  const early = post(Q, 2), mid = post(Q), taken = post(Q, 0, 'marko');
  reply(taken, 'iryna', 'Беру');
  await walk(0, 6);
  expect(h.state.takes.count).toMatchObject({ 'common seen': 3, 'common in': 3, 'common due': 2 });
  h.posts[CH][early].push({ id: String(NOON - MIN), author: 'Марко Тест', from: '8:marko', mine: false, text: 'Беру' }); // written a minute before, here only now
  h.posts[CH][mid].push({ id: String(NOON + 2 * MIN), author: 'Марко Тест', from: '8:marko', mine: false, text: 'Беру' });
  await walk(7, 59);
  expect(h.state.takes.count['common under']).toBeUndefined();
  await walk(60, 62);
  expect(h.state.takes.count['common under']).toBe(1);
  expect(h.logs.at(-1)).toMatch(/^takes: a post .*; today seen 3, in 3, .*due 2.*under 1$/);
});
test('the trial: a post held by a call for over an hour is counted as a mark once', async () => {
  only(CH);
  post(Q);
  await walk(0, 1);
  h.call = true;
  await walk(2, 61);
  h.call = false;
  await walk(62, 63);
  expect(h.state.takes.count['common due']).toBe(1);
});
test('the counts begin anew each day, of posts and of personal messages apart', async () => {
  channels(CH);
  h.says = () => 'no';
  post(Q); say('olena', Q);
  await walk(0, 0);
  expect(h.state.takes.count).toEqual({ 'common seen': 1, 'direct seen': 1 });
  vi.setSystemTime(NOON + 24 * 60 * MIN);
  post(Q);
  await takes.takeQuestions();
  expect([h.state.takes.count, h.state.takes.day]).toEqual([{ 'common seen': 1 }, new Date().toDateString()]);
});

const pending = (more: object = {}) => { h.drafts['7'] = { status: 'pending', at: Date.now(), chatId: CH, post: Object.keys(h.posts[CH])[0], title: 'Команда каси', text: 'x', kind: 'request', from: 'ai', since: Date.now(), take: { files: [], branch: '' }, ...more }; return h.drafts['7']; };
test('the user answered in the thread themselves: the card goes, and it is counted', async () => {
  only(CH);
  const mid = post(Q, 90), card = pending();
  await walk(0, 1);
  reply(mid, 'marko', LONG);
  await walk(2, 2);
  expect(card.status).toBe('pending');
  reply(mid, 'me', 'Так задумано, дивись картку');
  h.sending = '7'; // it is this card on its way
  await walk(3, 3);
  expect(card.status).toBe('pending');
  h.sending = '';
  await walk(4, 5);
  expect([card.status, today()]).toEqual(['answered', 'answered 1']);
});
test('the «taken» mark of the user\'s, or an agent\'s own card, closes nothing; a card untouched for a day goes', async () => {
  only(CH);
  const mid = post(Q, 90), card = pending({ take: undefined, at: NOON - 25 * 60 * MIN });
  reply(mid, 'me', 'Готово');
  await walk(0, 0);
  expect(card.status).toBe('pending');
  const own = pending({ since: last });
  h.settings.takenText = 'Взяв';
  reply(mid, 'me', 'Взяв');
  await walk(1, 1);
  expect(own.status).toBe('pending');
  own.at = NOON - 25 * 60 * MIN;
  await walk(2, 2);
  expect(own.status).toBe('rejected');
});
