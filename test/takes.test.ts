// "Takes questions itself", personal messages (src/takes.ts): which of them start a look into the code, how many, when, and what card comes of it.
// The clock and the neighbours are stood in; the rules, the filters and «what came after» are the real ones.
import os from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Look } from '../src/takeLook';
import type { ChatLine } from '../src/handoff';

type M = { id: string; author: string; mine: boolean; text: string; from?: string; images?: string[] };
type Talk = { title: string; type: string; kind?: string; msgs: M[] };
const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>, state: {} as any, saved: 0, disk: '', logs: [] as string[],
  talks: {} as Record<string, Talk>, lag: '', storeOff: false, known: ['8:olena', '8:marko', '8:iryna'] as string[] | null,
  status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true,
  asked: [] as { system: string; prompt: string; key: string; auto?: boolean }[], says: (_p: string): string => 'code',
  looks: [] as { title: string; lines: ChatLine[]; pictures: number; second: boolean; signal: AbortSignal }[], look: async (_s: AbortSignal): Promise<Partial<Look>> => ({}),
  drafts: {} as Record<string, any>, shown: [] as string[], sent: 0,
}));
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleState: () => h.idle }, dialog: {} }));
vi.mock('../src/base', () => ({ settings: h.settings, state: h.state, saveState: () => { h.saved++; h.disk = JSON.stringify(h.state.takes); }, errorText: (e: Error) => e.message, log: (...a: unknown[]) => { h.logs.push(a.join(' ')); } }));
vi.mock('../src/store', () => ({
  chats: async () => (h.storeOff ? null : Object.entries(h.talks).map(([id, { title, type, kind, msgs }]) => {
    const m = msgs.at(-1)!;
    return { id, title, type, preview: m.text, time: '12:00', unread: !m.mine, mention: false, lastId: m.id, lastAt: Number(m.id), lastMine: m.mine, lastAuthor: m.author, lastFrom: m.from, lastKind: kind ?? 'RichText/Html', lastText: m.text };
  })),
  history: async (c: { id: string }, n: number, { since = 0 } = {}) => (h.storeOff ? null : { msgs: h.talks[c.id].msgs.filter(m => Number(m.id) >= since && m.id !== h.lag).slice(-n) }),
  known: async (ids: string[]) => h.known && new Set(ids.filter(id => h.known!.includes(id))),
}));
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => h.quiet, screenBusy: () => h.full }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, callHere: async () => h.call }));
vi.mock('../src/aiuse', () => ({ get aiInfo() { return [{ id: 'claude', ready: h.claude }, { id: 'codex', ready: true }]; }, when: (id: string) => new Date(Number(id)).toTimeString().slice(0, 5),
  askAi: async (r: { system: string; prompt: string }, key: string, _s: AbortSignal, auto?: boolean) => { h.asked.push({ ...r, key, auto }); return h.says(r.prompt); } }));
vi.mock('../src/takeLook', () => ({ lookInto: async (q: any, signal: AbortSignal) => { h.looks.push({ ...q, signal }); return { answer: 'Так задумано.', files: ['kasa/price.ts:42'], branch: 'master', adds: true, why: '', ...(await h.look(signal)) }; } }));
vi.mock('../src/drafts', () => ({ addDraft: (d: object) => { const n = String(Object.keys(h.drafts).length + 1); h.drafts[n] = { ...d }; return n; }, agentCard: (n: string) => { h.shown.push(n); }, sendDraft: () => { h.sent++; } }));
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
const Q = 'Чому в чеку повернення ціна 0 грн?';
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  now();
  Object.assign(h.settings, { takeDirect: true, takePerDay: '10', aiOff: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', triage: false, takenText: '', projectDir: os.tmpdir(), presenceDays: [1, 2, 3, 4, 5] });
  Object.assign(h.state, { aiKept: {}, takes: { on: { direct: NOON - 180 * MIN }, items: [] } });
  Object.assign(h, { talks: {}, lag: '', storeOff: false, known: ['8:me', '8:olena', '8:marko', '8:iryna', '8:petro'], status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true, says: () => 'code', look: async () => ({}), drafts: {}, sent: 0 });
  h.asked.length = h.looks.length = h.shown.length = h.logs.length = last = 0;
  h.state.drafts = h.drafts;
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  expect(h.sent, 'nothing goes to a chat without a click').toBe(0);
  expect(h.logs.join('\n') + JSON.stringify(h.state.takes), 'counts and ids alone').not.toMatch(/Олена|Марко|Ірина|Петро|Іван|чек|ціна|задумано/i);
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
  say('olena', Q);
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
test('how a card ended is in the log, with no name', () => {
  takes.takeEnded({ chatId: 'olena', title: 'Олена Приклад' }, 'changed');
  expect(h.logs).toEqual([expect.stringMatching(/^takes: .*changed/)]);
});
