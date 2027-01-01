// "Takes questions itself" (src/takes.ts): which messages of the chosen people, channels and group chats start a look into the code, how many, when, what card comes of it, and what Soroka writes there by itself.
// The clock and the neighbours are stood in; the rules, the filters and «what came after» are the real ones.
import os from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Look } from '../src/takeLook';
import type { ChatLine } from '../src/handoff';

type M = { id: string; author: string; mine: boolean; text: string; from?: string; images?: string[]; subject?: string; replyTo?: string; quote?: string };
type Talk = { title: string; type: string; kind?: string; msgs: M[] };
const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>, state: {} as any, saved: 0, disk: '', savedAt: '', logs: [] as string[],
  talks: {} as Record<string, Talk>, posts: {} as Record<string, Record<string, M[]>>, places: {} as Record<string, string>, newest: {} as Record<string, number>, reads: [] as string[], lag: '', storeOff: false, known: ['8:olena', '8:marko', '8:iryna'] as string[] | null,
  status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true,
  asked: [] as { system: string; prompt: string; key: string; auto?: boolean }[], says: (_p: string): string => 'code',
  looks: [] as { title: string; lines: ChatLine[]; pictures: number; second: boolean; signal: AbortSignal }[], look: async (_s: AbortSignal): Promise<Partial<Look>> => ({}),
  drafts: {} as Record<string, any>, shown: [] as string[], sent: 0, sending: '',
  itself: new Set<string>(), members: {} as Record<string, string[]>, queue: async (): Promise<void> => {}, there: async () => { if (h.status !== 'ready') throw new Error('Teams is not there'); }, marks: [] as { id: string; text: string; quote?: any; post?: string; at: number }[], direct: async (): Promise<boolean> => true, backs: [] as string[][], back: async (): Promise<boolean> => true,
  minutes: [] as { n: string; words: string; up: () => void; held: (on: boolean) => void; now: () => unknown; stop: () => void }[], onScreen: '', ends: [] as (number | null)[], own: [] as { n: string; words: string; at: number }[], goes: async (): Promise<boolean> => true,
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
  members: (id: string) => h.members[id] ?? ['8:me', '8:olena'], places: () => h.places, newest: (id: string) => h.newest[id] ?? 0,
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
vi.mock('../src/drafts', () => ({ addDraft: (d: object) => { const n = String(Object.keys(h.drafts).length + 1); h.drafts[n] = { status: 'pending', at: Date.now(), ...d }; return n; }, draftsChanged: () => {}, isSending: (n: string) => h.sending === n, agentCard: (n: string) => { h.shown.push(n); }, sendDraft: () => { h.sent++; },
  minuteCard: (n: string, words: string, on: any) => { h.minutes.push({ n, words, ...on }); h.onScreen = n; }, minuteEnds: (_n: string, until: number | null) => { h.ends.push(until); },
  dropCard: (n: string) => { if (h.onScreen === n) { h.onScreen = ''; h.minutes.findLast(m => m.n === n)!.stop(); } }, // whatever takes it away, as toast.ts
  sendTaken: async (n: string, words: string, still: () => Promise<boolean>) => { await h.there(); await h.queue(); if (!(await still())) return false; h.own.push({ n, words, at: Date.now() }); const sent = await h.goes(); if (sent) h.drafts[n].status = 'sent'; return sent; } }));
vi.mock('../src/sendDirect', () => ({ takeBack: async (...a: string[]) => { await h.there(); h.backs.push(a); return h.back(); }, sendTo: () => { h.sent++; }, sendDirect: async (c: { id: string }, text: string, _files: unknown, quote: unknown, post: string | undefined, still: () => Promise<boolean>) => { await h.there(); await h.queue(); if (!(await still())) return false; h.marks.push({ id: c.id, text, quote, post, at: Date.now() }); h.savedAt = h.disk; return h.direct(); } }));
vi.mock('../src/quotes', () => ({ quoteBy: async (id: string, mid: string) => { const m = h.talks[id].msgs.find(x => x.id === mid); return m && { id: mid, from: m.from, who: m.author, text: m.text }; } }));

const MIN = 60_000, NOON = Date.parse('2026-12-31T12:00:00'); // a Thursday
const now = (min = 0) => vi.setSystemTime(NOON + min * MIN);
let takes: typeof import('../src/takes');
const restart = async () => { vi.resetModules(); takes = await import('../src/takes'); }; // what is kept in memory is gone, state.json stays
let last = 0;
// A message `ago` minutes old in a one-on-one of that name; two at one moment have different ids, as in Teams
function say(id: string, text: string, ago = 1, more: Partial<M & Omit<Talk, 'msgs'>> = {}) {
  const { title = PEOPLE[id] ?? 'Петро Тест', type = 'direct', kind, ...m } = more;
  const talk = (h.talks[id] ??= { title, type, msgs: [] });
  talk.kind = kind;
  last = Math.max(last + 1, Date.now() - ago * MIN);
  talk.msgs.push({ id: String(last), author: m.mine ? 'Іван Петренко' : talk.title, from: m.mine ? '8:me' : `8:${id}`, mine: false, text, ...m });
  return String(last);
}
const Q = 'Чому в чеку повернення ціна 0 грн?', CH = '19:kasa@thread.tacv2';
const PEOPLE: Record<string, string> = { olena: 'Олена Приклад', marko: 'Марко Тест', iryna: 'Ірина Зразок', petro: 'Петро Тест', me: 'Іван Петренко' }, FOLK = ['olena', 'marko', 'iryna'];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  now();
  Object.assign(h.settings, { takeChannels: FOLK.map(id => ({ id, title: PEOPLE[id] })), takePerDay: '10', aiOff: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', triage: false, takenText: '', projectDir: os.tmpdir(), presenceDays: [1, 2, 3, 4, 5] });
  Object.assign(h.state, { aiKept: {}, takes: { on: Object.fromEntries(FOLK.map(id => [id, NOON - 180 * MIN])), items: [] } });
  Object.assign(h, { talks: {}, posts: {}, places: { [CH]: 'Команда каси' }, newest: {}, sending: '', lag: '', storeOff: false, known: ['8:me', '8:olena', '8:marko', '8:iryna', '8:petro'], status: 'ready', call: false, idle: 'active', quiet: false, full: false, claude: true, says: () => 'code', look: async () => ({}), drafts: {}, sent: 0, onScreen: '', direct: async () => true, goes: async () => true });
  h.itself.clear(); h.members = {}; h.queue = async () => {}; h.back = async () => true;
  h.backs.length = h.marks.length = h.minutes.length = h.ends.length = h.own.length = h.asked.length = h.reads.length = h.looks.length = h.shown.length = h.logs.length = last = 0;
  h.state.drafts = h.drafts;
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  expect(h.sent, 'nothing goes to a chat without a click').toBe(0);
  expect([...h.marks.map(m => m.id), ...h.own.map(o => h.drafts[o.n].chatId)].filter(id => !h.itself.has(id)), 'but where the user let Soroka write by itself').toEqual([]);
  expect(h.logs.join('\n') + JSON.stringify(h.state.takes), 'counts and ids alone').not.toMatch(/Олена|Марко|Ірина|Петро|Іван|Команда|чек|ціна|задумано/i);
});
const taken = () => Object.values(takes.takenToday()).reduce((a, b) => a + b, 0);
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
  expect([h.shown, taken(), Number(own) < Number(mid)]).toEqual([['1'], 1, true]);
  expect(h.logs.filter(l => l.startsWith('takes: '))).toHaveLength(2); // sorted, looked into
});

const NOT: [string, () => void][] = [
  ['written before the person was added', () => { say('olena', Q, 5); h.state.takes.on.olena = NOON - 4 * MIN; }],
  ['31 minutes old', () => { say('olena', Q, 31); }],
  ['a person not chosen', () => { say('petro', Q); }],
  ['a group chat not chosen', () => { say('19:x@thread.v2', Q, 1, { type: 'group', author: 'Олена Приклад', from: '8:olena' }); }],
  ['a meeting\'s chat not chosen', () => { say('19:x@thread.v2', Q, 1, { type: 'meeting', author: 'Олена Приклад', from: '8:olena' }); }],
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
  expect(taken()).toBe(2);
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
  ['that person\'s own number', Array.from({ length: 3 }, () => item({ conv: 'olena' })), 'place'],
])('over a limit no AI is asked: %s', async (_what, items, which) => {
  h.settings.takePerDay = '5';
  h.settings.takeChannels = [{ id: 'olena', title: PEOPLE.olena, perDay: 3 }];
  h.state.takes.items = items;
  say('olena', Q);
  await takes.takeQuestions();
  await takes.takeQuestions();
  expect([h.asked.length, looked(), h.logs.filter(l => l.includes(`limit (${which})`)).length]).toEqual([0, 0, 1]);
});
test('twenty a day from one person: often, and from that one alone; the count of each is told', async () => {
  Object.assign(h.settings, { takePerDay: '100', takeChannels: [{ id: 'olena', title: PEOPLE.olena, perDay: 20 }, { id: 'marko', title: PEOPLE.marko }] });
  h.state.takes.items = [...Array.from({ length: 19 }, () => item({ conv: 'olena', from: '8:olena' })), item({ conv: 'marko', from: '8:marko' })];
  say('olena', Q);
  await takes.takeQuestions();
  expect(looked()).toBe(1);
  expect(takes.takenToday()).toEqual({ olena: 20, marko: 1 });
  now(1);
  say('olena', 'А чому округлення вниз?'); say('marko', Q);
  await takes.takeQuestions();
  expect([looked(), cards().at(-1).chatId]).toEqual([2, 'marko']);
});
test('several questions found at once: the day\'s number holds for them too', async () => {
  h.settings.takePerDay = '5';
  h.state.takes.items = Array.from({ length: 4 }, (_, i) => item({ conv: `x${i}`, from: `8:x${i}` }));
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect([looked(), taken()]).toEqual([1, 5]);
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
  expect([looked(), cards().length, taken()]).toEqual([1, 0, 1]);
});
test('what is older than a day is not kept', async () => {
  h.state.takes.items = [item({ at: NOON - 25 * 60 * MIN }), item({})];
  await takes.takeQuestions();
  expect(h.state.takes.items).toHaveLength(1);
});

test.each([['the people removed', { takeChannels: [] }], ['«Не використовувати ШІ»', { aiOff: true }]])('%s during a look: it is stopped, no card; on again, what came before is not taken', async (_what, off) => {
  const { takeChannels } = h.settings;
  h.look = async () => { Object.assign(h.settings, off); await takes.takeQuestions(); return {}; };
  say('olena', Q, 2); say('marko', Q, 1);
  await takes.takeQuestions();
  expect([looked(), h.looks[0].signal.aborted, cards().length]).toEqual([1, true, 0]);
  Object.assign(h.settings, { takeChannels, aiOff: false });
  h.look = async () => ({});
  await takes.takeQuestions();
  expect(h.state.takes.on).toEqual({ olena: NOON, marko: NOON, iryna: NOON });
  now(2);
  await takes.takeQuestions();
  expect([looked(), h.asked.length]).toEqual([1, 2]);
  say('iryna', Q);
  await takes.takeQuestions();
  expect(looked()).toBe(2);
});
test('switched off while the AI sorts: its «yes» starts nothing, later neither', async () => {
  const { takeChannels } = h.settings;
  h.says = () => { h.settings.takeChannels = []; void takes.takeQuestions(); return 'code'; };
  say('olena', Q);
  await takes.takeQuestions();
  h.settings.takeChannels = takeChannels;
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
  h.settings.takeChannels = [];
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
  takes.takeEnded({ chatId: 'olena' }, 'changed');
  takes.takeEnded({ chatId: CH }, 'sent'); takes.takeEnded({ chatId: CH }, 'sent');
  takes.takeEnded({ chatId: '19:x@thread.v2' }, 'sent');
  expect(h.logs).toEqual([expect.stringMatching(/^takes: .*personal message.*changed; today changed 1$/), expect.stringMatching(/post.*sent; today sent 1$/), expect.stringMatching(/today sent 2$/), expect.stringMatching(/group message.*; today sent 1$/)]);
});
test('off and on again is no absence', async () => {
  const { takeChannels } = h.settings;
  await takes.takeQuestions();
  h.settings.takeChannels = [];
  await takes.takeQuestions();
  now(30);
  h.settings.takeChannels = takeChannels;
  await takes.takeQuestions();
  expect(h.logs).toEqual([]);
});

// ---------- posts of the chosen channels, where it only prepares an answer: Soroka writes nothing there (afterEach has it) ----------
const OTHER = '19:sklad@thread.tacv2', G = '19:proekt@thread.v2';
type Does = 'mark' | 'own' | undefined;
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
// Set for these tests: five minutes for the others where a card is prepared, none where Soroka writes by itself. What is there by default has tests of its own
const entry = (id: string, does?: Does) => ({ id, ...(id.startsWith('19:') && { wait: does ? 0 : 300 }), title: { [CH]: 'Команда каси', [OTHER]: 'Команда складу', [G]: 'Команда проєкту' }[id] ?? PEOPLE[id], ...(does && { does }) });
const add = (...ids: string[]) => { h.settings.takeChannels = [...h.settings.takeChannels as object[], ...ids.map(id => entry(id))]; for (const id of ids) h.state.takes.on[id] ??= NOON - 180 * MIN; };
const only = (...ids: string[]) => { h.settings.takeChannels = []; for (const id of FOLK) delete h.state.takes.on[id]; add(...ids); };
const set = (id: string, does: Does) => { if (does) h.itself.add(id); h.settings.takeChannels = (h.settings.takeChannels as { id: string }[]).map(c => (c.id === id ? entry(id, does) : c)); };
// The watcher's looks minute by minute: one more than 2 minutes after the last is an absence
const walk = async (from: number, to: number) => { for (let m = from; m <= to; m++) { now(m); await takes.takeQuestions(); } };
const LONG = 'Ціна береться з картки товару на момент продажу, а не з прайсу, тому після переоцінки вона в чеку повернення інша.';
const today = () => h.logs.findLast(l => l.includes('; today '))!.split('; today ')[1];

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
  expect([h.shown, h.asked.length, taken()]).toEqual([['1'], 1, 1]);
});
test('what its author adds is in the look, and is no answer', async () => {
  only(CH);
  const mid = post('Привіт, є питання');
  now(1);
  const more = reply(mid, 'olena', LONG);
  await walk(1, 5);
  expect(h.asked[0].prompt).toContain(LONG);
  expect(looked()).toBe(0); // its five minutes are from the last word
  await walk(6, 6);
  expect([h.looks[0].second, h.looks[0].lines.length, cards()[0].since]).toEqual([false, 2, Number(more)]);
});
test('over the limit, ten a day from one channel by default, a post is not even sorted', async () => {
  only(CH);
  h.settings.takePerDay = '50';
  h.state.takes.items = Array.from({ length: 10 }, (_, n) => item({ key: `post:${CH}|${n}`, place: 'common', conv: CH, mid: String(n), from: `8:${n}` }));
  post(Q);
  await walk(0, 6);
  expect([h.asked.length, looked()]).toEqual([0, 0]);
  expect(h.logs.join('\n')).toContain('a post left, over the limit (place)');
});
test.each(['👀 Беру в роботу', LONG, 'А на якій касі це?', '+1'])('a colleague is at it before Soroka (%s): no AI is asked, no look and no card, also once they have answered', async said => {
  only(CH);
  const mid = post(Q);
  now(1);
  reply(mid, 'marko', said);
  await walk(1, 8);
  now(9);
  reply(mid, 'marko', LONG);
  await walk(9, 45);
  expect([h.asked.length, looked(), cards().length]).toEqual([0, 0, 0]);
  expect(today()).toBe('seen 1, others 1');
  expect(h.logs.join()).toContain('a post is left: somebody is at it');
});
test('a colleague takes it while it waits: left at once, and the log says so', async () => {
  only(CH);
  const mid = post(Q);
  await walk(0, 2);
  reply(mid, 'marko', 'Беру');
  await walk(3, 3);
  expect(h.logs.at(-1)).toMatch(/^takes: a post is left: somebody is at it; today seen 1, in 1, others 1$/);
  await walk(4, 45);
  expect([h.asked.length, looked(), cards().length]).toEqual([1, 0, 0]);
});
test('nothing set but the channel: a minute for the others after the asker\'s last word, then the look', async () => {
  only(CH);
  h.settings.takeChannels = [{ id: CH, title: 'Команда каси' }];
  const mid = post(Q);
  await takes.takeQuestions();
  now(0.9);
  reply(mid, 'olena', 'Це каса 3');
  await takes.takeQuestions();
  now(1.8);
  await takes.takeQuestions();
  expect(looked()).toBe(0);
  now(1.9);
  await takes.takeQuestions();
  expect([looked(), h.shown]).toEqual([1, ['1']]);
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
  ['a colleague took it', mid => { reply(mid, 'marko', 'Беру'); }],
  ['a colleague answered', mid => { reply(mid, 'marko', LONG); }],
  ['the code does not tell', () => ({ answer: '', why: 'none' })],
  ['the look failed', () => ({ answer: '', files: [], why: 'failed' })],
])('during the look or after it %s: no card, and it is counted', async (_what, look) => {
  only(CH);
  const mid = post(Q);
  h.look = async () => (await look(mid) ?? {}) as Partial<Look>;
  await walk(0, 9);
  expect([looked(), cards().length, today()]).toEqual([1, 0, 'seen 1, in 1, looks 1']);
});
test.each<[string, (mid: string) => unknown, object]>([
  ['its text was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], text: `${Q} І ПДВ?` }; }, { take: { why: 'written' } }],
  ['its subject was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], subject: 'Каса' }; }, { take: { why: 'written' } }],
  ['its author wrote', mid => { reply(mid, 'olena', 'Це каса 3'); }, { later: [{ who: 'Олена Приклад', text: 'Це каса 3' }] }],
  ['the thread could not be read again', () => { h.storeOff = true; }, { text: 'Так задумано.' }],
  ['something like a password came out', () => ({ answer: '', why: 'password' }), { text: '', take: { why: 'password' } }],
])('during the look %s: the card says so', async (_what, look, card) => {
  only(CH);
  const mid = post(Q);
  h.look = async () => (await look(mid) ?? {}) as Partial<Look>;
  await walk(0, 5);
  expect(cards()).toMatchObject([card]);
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
  only(CH);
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
test('the people and the channels do not touch each other', async () => {
  only(CH);
  say('olena', Q); post(Q, 0, 'marko');
  await walk(0, 5);
  expect(cards().map(d => d.chatId)).toEqual([CH]);
  h.settings.takeChannels = [entry('iryna')];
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

test('the counts begin anew each day, of posts and of personal messages apart', async () => {
  add(CH);
  h.says = () => 'no';
  post(Q); say('olena', Q);
  await walk(0, 0);
  expect(h.state.takes.count).toEqual({ 'post seen': 1, 'personal message seen': 1 });
  vi.setSystemTime(NOON + 24 * 60 * MIN);
  post(Q);
  await takes.takeQuestions();
  expect([h.state.takes.count, h.state.takes.day]).toEqual([{ 'post seen': 1 }, new Date().toDateString()]);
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

// ---------- where the user let Soroka write by itself: «Взяв у роботу» (mark), and the answer too, after a minute on a card (own) ----------
const { t } = await import('../src/i18n');
const TAKEN = t('post.taken'), HEAD = (branch = 'master') => t('take.head', { branch: branch && t('take.branch', { branch }) });
const gone = (id: string) => { for (const msgs of [...Object.values(h.talks).map(x => x.msgs), ...Object.values(h.posts).flatMap(p => Object.values(p))]) { const n = msgs.findIndex(m => m.id === id); if (n >= 0) msgs.splice(n, 1); } };
// Teams' data has what was sent, as its page writes it there
const alive = () => {
  h.back = async () => { gone(h.backs.at(-1)![1]); return true; };
  h.direct = async () => { const { text, quote, post: mid } = h.marks.at(-1)!; if (mid) reply(mid, 'me', text); else chat('me', text, 0, { replyTo: quote.who, quote: quote.text }); return true; };
  h.goes = async () => { const { n, words } = h.own.at(-1)!, { chatId, post: mid } = h.drafts[n]; if (mid) reply(mid, 'me', words); else chat('me', words); return true; };
};
const verdict = (v: string) => { h.says = p => (p.includes('The answer:') ? v : 'code'); };
const wait = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
const card = () => h.minutes.at(-1)!;
// A question in the channel set so, marked and looked into; its minute's card is there, not on screen yet
async function minute(...[text = Q, ...more]: Partial<Parameters<typeof post>>) {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  const mid = post(text, ...more);
  await walk(0, 1);
  return mid;
}

test('«take it, the answer is mine»: the mark at once and once, saved before it goes; the look a minute later, the card says when, the user sends', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  expect(h.marks).toEqual([{ id: CH, text: TAKEN, quote: undefined, post: mid, at: NOON }]);
  expect(JSON.parse(h.savedAt).items).toMatchObject([{ mid, marked: NOON }]);
  expect(looked()).toBe(0);
  await walk(1, 8);
  expect([h.marks.length, looked(), h.asked.length, h.minutes.length, h.shown]).toEqual([1, 1, 1, 0, ['1']]);
  expect(h.looks[0].lines.map(l => l.text)).toEqual([Q]); // Soroka's own mark is not in the talk
  expect(cards()).toMatchObject([{ post: mid, text: 'Так задумано.', take: { marked: NOON, files: ['kasa/price.ts:42'] } }]);
  expect(cards()[0].take).not.toHaveProperty('why');
  expect(today()).toBe('seen 1, in 1, marked 1, looks 1, cards 1');
});
test('the user\'s own words of the mark, if they set them', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.settings.takenText = 'Дивлюся';
  post(Q);
  await walk(0, 1);
  expect([h.marks.map(m => m.text), looked()]).toEqual([['Дивлюся'], 1]);
});
test('what the asker adds after the mark is waited for: the look comes a minute after their last word', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  now(0.8);
  reply(mid, 'olena', 'Це каса 3');
  await walk(1, 1);
  expect(looked()).toBe(0);
  await walk(2, 2);
  expect(h.looks[0].lines.map(l => l.text)).toEqual([Q, 'Це каса 3']);
});
test('a restart between the mark and its look: no second mark, the card comes', async () => {
  only(CH); set(CH, 'mark');
  h.direct = () => new Promise(() => {}); // it stops right in the send
  post(Q);
  void takes.takeQuestions();
  await vi.waitFor(() => expect(h.marks).toHaveLength(1));
  h.state.takes = JSON.parse(h.disk);
  await restart();
  await walk(1, 3);
  expect([h.marks.length, looked(), cards().length]).toEqual([1, 1, 1]);
});
test.each<[string, () => Promise<boolean>, string]>([
  ['Teams has no way to write it', async () => false, 'no'],
  ['Teams is not connected', async () => { throw Object.assign(new Error('x'), { status: 503 }); }, 'no'],
  ['Teams did not say', async () => { throw Object.assign(new Error('x'), { unsure: true }); }, 'unsure'],
])('the mark: %s: not tried again, and the card says so', async (_what, direct, unmarked) => {
  only(CH); set(CH, 'mark');
  h.direct = direct;
  post(Q);
  await walk(0, 4);
  expect(h.marks).toHaveLength(1);
  expect(cards()).toMatchObject([{ take: { unmarked } }]);
  expect(cards()[0].take).not.toHaveProperty('marked');
  expect(today()).not.toContain('marked');
});
test.each<[string, (mid: string) => unknown]>([
  ['a colleague took it', mid => reply(mid, 'marko', 'Беру')],
  ['a colleague answered', mid => reply(mid, 'marko', LONG)],
  ['a colleague asked back', mid => reply(mid, 'marko', 'А на якій касі це?')],
  ['the user wrote there', mid => reply(mid, 'me', 'Гляну')],
  ['the user took it in their own hand', mid => reply(mid, 'me', TAKEN)],
])('%s first: no mark, no look', async (_what, first) => {
  only(CH); set(CH, 'own'); alive();
  first(post(Q, 1));
  await walk(0, 40);
  expect([h.marks.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('nothing set but to take it: the mark waits a minute for somebody else to; taken in it, nothing is written', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.settings.takeChannels = [{ id: CH, title: 'Команда каси', does: 'mark' }];
  post(Q); const other = post(Q, 0, 'iryna');
  await takes.takeQuestions();
  now(0.5);
  reply(other, 'marko', 'Взяв у роботу');
  await takes.takeQuestions();
  expect(h.marks).toEqual([]);
  await walk(1, 3);
  expect([h.marks.length, looked(), h.shown]).toEqual([1, 1, ['1']]);
});
test('over a limit neither the mark nor a look', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.state.takes.items = Array.from({ length: 3 }, (_, n) => item({ place: 'mark', conv: CH, mid: String(n), from: `8:${n}`, marked: NOON - 20 * MIN }));
  post(Q);
  await walk(0, 1);
  expect([h.marks.length, looked()]).toEqual([1, 1]);
  h.settings.takePerDay = '4';
  post(Q, 0, 'marko');
  await walk(2, 4);
  expect([h.marks.length, looked(), h.logs.some(l => l.includes('limit (day)'))]).toEqual([1, 1, true]);
});
test.each<[string, (mid: string) => unknown, object]>([
  ['the code does not tell', () => ({ answer: '', files: [], why: 'none' }), { text: '', take: { why: 'none' } }],
  ['the look failed', () => ({ answer: '', files: [], why: 'failed' }), { text: '', take: { why: 'failed' } }],
  ['something like a password came out', () => ({ answer: '', why: 'password' }), { text: '', take: { why: 'password' } }],
])('after the mark there is a card also when %s: an answer was promised', async (_what, look, is) => {
  only(CH); set(CH, 'own'); alive();
  const mid = post(Q);
  h.look = async () => look(mid) as Partial<Look>;
  await walk(0, 2);
  expect(cards()).toMatchObject([is]);
  expect(cards()[0].take.marked).toBe(NOON);
  expect([h.shown, h.minutes.length]).toEqual([['1'], 0]);
});
test('after the mark a colleague took it and answered: a look with their words in it; there is something to add, and the card says who answered', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  now(0.5);
  reply(mid, 'marko', 'Беру в роботу');
  const said = reply(mid, 'marko', LONG);
  reply(mid, 'marko', `${LONG} Ще раз.`); reply(mid, 'iryna', 'Дякую!');
  await walk(1, 3);
  expect(h.looks).toMatchObject([{ second: true, lines: [{ text: Q }, { author: 'Марко Тест', text: 'Беру в роботу' }, { text: LONG }, { text: `${LONG} Ще раз.` }, { author: 'Ірина Зразок' }] }]);
  expect(cards()).toMatchObject([{ take: { files: ['kasa/price.ts:42'], marked: NOON, adds: true, others: [{ who: 'Марко Тест', at: Number(said) }] } }]);
  expect([cards()[0].take.why, cards()[0].later, h.backs]).toEqual([undefined, undefined, []]);
});
test('the answer that was looked at was changed meanwhile: the card says so', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  now(0.5);
  reply(mid, 'marko', LONG);
  h.look = async () => { h.posts[CH][mid][2] = { ...h.posts[CH][mid][2], text: `${LONG} Виправив.` }; return {}; };
  await walk(1, 1);
  expect(cards()).toMatchObject([{ take: { why: 'written', adds: true } }]);
});
test('after the mark a colleague answered all of it: a card that says so', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.look = async () => ({ answer: '', adds: false });
  const mid = post(Q);
  await walk(0, 0);
  reply(mid, 'marko', LONG);
  await walk(1, 1);
  expect(h.looks[0].second).toBe(true);
  expect(cards()).toMatchObject([{ text: '', take: { why: 'answered', marked: NOON, others: [{ who: 'Марко Тест' }] } }]);
});
test('after the mark somebody from outside wrote there: no look, a card with none', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  h.known = ['8:me', '8:olena'];
  reply(mid, 'petro', 'І в нас так само, до речі');
  await walk(1, 3);
  expect([looked(), h.shown]).toEqual([0, ['1']]);
  expect(cards()).toMatchObject([{ text: '', take: { why: 'failed', marked: NOON } }]);
});
test.each<[string, (mid: string) => unknown]>([
  ['the user wrote', mid => reply(mid, 'me', 'Гляну')],
  ['the question was deleted', mid => { h.posts[CH][mid] = []; }],
  ['the user gave it to the agent', async mid => (await import('../src/later')).handed(`post:${CH}/${mid}`)],
])('after the mark %s: no card', async (_what, change) => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  await change(mid);
  await walk(1, 3);
  expect([h.marks.length, looked(), cards().length]).toEqual([1, 0, 0]);
});
// What a colleague wrote at that moment, seen in Teams' data only after the mark went
const before = (text: string, at: number, who = 'marko', more: Partial<M> = {}): M => ({ id: String(at), author: PEOPLE[who], from: `8:${who}`, mine: false, text, ...more });
test('an answer written before the mark that came here after it is counted; the mark stays', async () => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q, 0.5);
  await walk(0, 0);
  h.posts[CH][mid].splice(1, 0, before(LONG, NOON - 1000));
  await walk(1, 1);
  expect(h.state.takes.count).toMatchObject({ 'post marked': 1, 'post late': 1 });
  expect([h.backs, looked()]).toEqual([[], 1]);
});
test('somebody\'s «taken» was written a moment before Soroka\'s mark: in a few seconds that mark is taken back, once, and the question is theirs', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  const mid = post(Q, 0.5);
  await walk(0, 0);
  const own = h.posts[CH][mid][1].id;
  h.posts[CH][mid].splice(1, 0, before('👀 Взяв у роботу', Number(own) - 400));
  await wait(3);
  await takes.takeQuestions();
  expect([h.backs, looked()]).toEqual([[], 0]); // too early to tell, and no look till then
  await wait(4); // by itself, not at the watcher's next look
  expect(h.backs).toEqual([[CH, own]]);
  expect(h.logs.at(-1)).toMatch(/^takes: a post has its mark taken back: somebody took it first; today seen 1, in 1, marked 1, back 1, others 1$/);
  reply(mid, 'marko', LONG); reply(mid, 'olena', 'Дякую, а чому тоді в іншому чеку ціна є?');
  await walk(1, 5);
  expect([h.backs.length, h.marks.length, looked(), cards().length]).toEqual([1, 1, 0, 0]);
});
test.each<[string, (mid: string, own: string) => void]>([
  ['a «taken» after the mark', (mid, own) => { h.posts[CH][mid].push(before('Беру', Number(own) + 1)); }],
  ['a question of a colleague before it', (mid, own) => { h.posts[CH][mid].splice(1, 0, before('Хто візьме?', Number(own) - 400)); }],
  ['a «taken» before it, and Teams does not take the mark back', (mid, own) => { h.posts[CH][mid].splice(1, 0, before('Беру', Number(own) - 400)); h.back = async () => false; }],
])('%s: the mark stays, and the answer comes on a card', async (what, change) => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q, 2);
  await walk(0, 0);
  change(mid, h.posts[CH][mid][1].id);
  await wait(7);
  await walk(1, 4);
  expect([h.marks.length, looked(), h.shown]).toEqual([1, 1, ['1']]);
  expect(h.backs).toHaveLength(what.includes('does not') ? 1 : 0); // tried once
});
test('Teams did not say that the mark is gone, but it is: no look and no card, the question is theirs', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  const mid = post(Q, 0.5);
  await walk(0, 0);
  const own = h.posts[CH][mid][1].id;
  h.posts[CH][mid].splice(1, 0, before('Беру', Number(own) - 400));
  h.back = async () => false;
  await wait(7);
  expect([h.backs.length, looked()]).toEqual([1, 0]);
  gone(own);
  await walk(1, 5);
  expect([h.backs.length, h.marks.length, looked(), cards().length]).toEqual([1, 1, 0, 0]);
});
test.each<[string, (mid: string, own: string) => void]>([
  ['two messages with its words', (mid, own) => { h.posts[CH][mid].push({ ...h.posts[CH][mid].at(-1)!, id: String(Number(own) + 9000) }); }],
  ['the one there is from another time', (mid, own) => { h.posts[CH][mid].at(-1)!.id = String(Number(own) + 2 * MIN); }],
])('which message is Soroka\'s own mark is not known for sure (%s): none is deleted', async (_what, change) => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q, 2);
  await walk(0, 0);
  h.posts[CH][mid].splice(1, 0, before('Беру', NOON - 400));
  change(mid, h.posts[CH][mid].at(-1)!.id);
  await wait(7);
  await walk(1, 4);
  expect([h.backs, h.shown]).toEqual([[], ['1']]);
});
test('the mark could not be written and a colleague took it: nothing was promised, no look and no card', async () => {
  only(CH); set(CH, 'mark');
  h.direct = async () => false;
  const mid = post(Q);
  await walk(0, 0);
  reply(mid, 'marko', 'Беру');
  await walk(1, 4);
  expect([h.marks.length, looked(), cards().length]).toEqual([1, 0, 0]);
});
test('a mark Teams did not confirm is not taken back', async () => {
  only(CH); set(CH, 'mark');
  const mid = post(Q, 2);
  h.direct = async () => { reply(mid, 'me', TAKEN); throw Object.assign(new Error('x'), { unsure: true }); };
  await walk(0, 0);
  h.posts[CH][mid].splice(1, 0, before('Беру', NOON - 1000));
  await walk(1, 2);
  expect([h.marks.length, h.backs]).toEqual([1, []]);
});
test('set otherwise between the sorting and the mark: nothing is written, it is prepared as in a common one', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.says = () => { set(CH, undefined); return 'code'; };
  post(Q);
  await walk(0, 4);
  expect([h.marks.length, looked()]).toEqual([0, 0]);
  await walk(5, 5);
  expect([h.marks.length, looked(), h.shown]).toEqual([0, 1, ['1']]);
});
test('a post found while the channel was a common one stays so', async () => {
  only(CH); alive();
  post(Q);
  await walk(0, 1);
  set(CH, 'own');
  await walk(2, 6);
  expect([h.marks.length, h.minutes.length, h.shown]).toEqual([0, 0, ['1']]);
});

test('«answer by itself»: the mark, the look, a second AI, a minute on a card, one send with the 🤖 line first', async () => {
  h.settings.label = false; // that line is there all the same
  const mid = await minute(Q, 0, 'olena', { subject: 'Повернення' });
  expect(h.asked).toHaveLength(2);
  expect(h.asked[1]).toMatchObject({ key: 'triageModel', auto: true, prompt: expect.stringMatching(/The question:\n  Повернення\s+Чому[\s\S]*The answer:\n  Так задумано\./) });
  expect([h.minutes.length, h.shown, h.own, h.ends]).toEqual([1, [], [], []]); // not on screen yet: no time runs
  expect(cards()).toMatchObject([{ status: 'pending', post: mid, text: 'Так задумано.', take: { marked: NOON } }]);
  await wait(120);
  expect(h.own).toEqual([]);
  card().up();
  const ends = Date.now() + 60_000;
  expect(h.ends).toEqual([ends]);
  await wait(59.9);
  expect(h.own).toEqual([]);
  await wait(0.2);
  expect(h.own).toEqual([{ n: '1', words: `${HEAD()}\nТак задумано.`, at: ends }]);
  expect(HEAD()).toMatch(/^🤖 .*master/);
  expect([cards()[0].status, h.onScreen]).toEqual(['sent', '']);
  await walk(5, 12);
  expect([h.own.length, h.marks.length, looked(), h.shown]).toEqual([1, 1, 1, []]);
  expect(today()).toBe('seen 1, in 1, marked 1, looks 1, cards 1, own 1');
});
test('it is written down before the answer goes: a restart in the send sends no second one', async () => {
  await minute();
  let disk = '';
  h.goes = () => { disk = h.disk; return new Promise(() => {}); };
  card().up();
  await wait(60);
  h.state.takes = JSON.parse(disk);
  expect(h.state.takes.items).toMatchObject([{ step: 'done', answered: expect.any(Number) }]);
  await restart();
  await walk(3, 6);
  expect([h.own.length, h.minutes.length, h.shown]).toEqual([1, 1, []]);
});
test('files of no repository: the 🤖 line without the brackets of the branch', async () => {
  h.look = async () => ({ branch: '' });
  await minute();
  expect(card().words).toBe(`${HEAD('')}\nТак задумано.`);
  expect(card().words).not.toMatch(/[()]/);
});
test.each<[string, (mid: string) => unknown, string]>([
  ['no file is named', () => ({ files: [] }), 'files'],
  ['a colleague wrote during the look', mid => { reply(mid, 'marko', 'Дивлюся теж'); }, 'written'],
  ['the asker wrote during the look', mid => { reply(mid, 'olena', 'Вже не треба'); }, 'written'],
  ['the question was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], text: `${Q} І ПДВ?` }; }, 'written'],
  ['the thread could not be read again', () => { h.storeOff = true; }, 'command'],
  ['something like a password came out', () => ({ answer: '', why: 'password' }), 'password'],
  ['the second AI: a promise', () => { verdict('promise'); }, 'promise'],
  ['the second AI: about a person', () => { verdict('people'); }, 'people'],
  ['the second AI: code in it', () => { verdict('code'); }, 'code'],
  ['the second AI is not sure', () => { verdict('well, ok'); }, 'other'],
  ['the second AI does not answer', () => { h.says = () => { throw new Error('limit'); }; }, 'other'],
])('%s: it does not go by itself, the usual card says why', async (_what, look, why) => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  const mid = post(Q);
  h.look = async () => (look(mid) ?? {}) as Partial<Look>;
  await walk(0, 1);
  h.storeOff = false;
  await walk(2, 5);
  expect([h.minutes.length, h.own.length, h.shown]).toEqual([0, 0, ['1']]);
  expect(cards()).toMatchObject([{ take: { why, marked: NOON } }]);
});
test('the mark could not be written: the answer does not go by itself either', async () => {
  only(CH); set(CH, 'own'); verdict('ok');
  h.direct = async () => false;
  post(Q);
  await walk(0, 3);
  expect([h.minutes.length, h.shown, cards()[0].take]).toEqual([0, ['1'], expect.objectContaining({ why: 'command', unmarked: 'no' })]);
});
test('a channel lowered to «the answer is mine» after the mark: no minute, the usual card', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  post(Q);
  await walk(0, 0);
  set(CH, 'mark');
  await walk(1, 2);
  expect([h.minutes.length, h.shown, h.asked.length]).toEqual([0, ['1'], 1]);
});

test.each<[string, (mid: string) => unknown, string]>([
  ['a colleague wrote', mid => reply(mid, 'marko', 'Беру'), 'written'],
  ['the question was changed', mid => { h.posts[CH][mid][0] = { ...h.posts[CH][mid][0], text: `${Q} І ПДВ?` }; }, 'written'],
  ['the question was deleted', mid => { h.posts[CH][mid].shift(); }, 'written'],
  ['the thread is not to be read', () => { h.storeOff = true; }, 'command'],
])('during the minute %s: it does not go, its card stays for the user with why', async (_what, change, why) => {
  const mid = await minute();
  card().up();
  await wait(30);
  await change(mid);
  await wait(31);
  expect([h.own.length, h.onScreen, h.shown, cards()[0].take.why, cards()[0].status]).toEqual([0, '', ['1'], why, 'pending']);
  h.storeOff = false;
  await walk(4, 8);
  expect([h.own.length, h.minutes.length]).toEqual([0, 1]);
});
test('during the minute the user wrote there: it does not go, and no card', async () => {
  const mid = await minute();
  card().up();
  reply(mid, 'me', 'Гляну сам');
  await wait(61);
  expect([h.own.length, h.onScreen, h.shown]).toEqual([0, '', []]);
  await walk(4, 4);
  expect(cards()[0].status).toBe('answered');
});
test('Teams has no command at the last moment: the usual card; Teams did not say whether it went: never a second try', async () => {
  await minute();
  h.goes = async () => false;
  card().up();
  await wait(61);
  expect([h.own.length, h.shown, cards()[0].take.why]).toEqual([1, ['1'], 'command']);
  expect(h.state.takes.items[0]).not.toHaveProperty('answered');
  now(3);
  post(Q, 0, 'marko');
  await walk(3, 4);
  h.goes = async () => { throw new Error('unsure'); }; // its card and a toast say it: drafts.ts sendTaken
  card().up();
  await wait(61);
  await walk(6, 10);
  expect([h.own.length, h.minutes.length, h.shown]).toEqual([2, 2, ['1']]);
});
test.each<[string, () => void, string[]]>([
  ['the answer is the user\'s to send now', () => set(CH, 'mark'), ['1']],
  ['Soroka only prepares there now', () => set(CH, undefined), ['1']],
  ['the channel was removed', () => { h.settings.takeChannels = []; }, []],
  ['«Не використовувати ШІ»', () => { h.settings.aiOff = true; }, []],
])('during the minute the settings change, %s: at once, it does not go', async (_what, change, shown) => {
  await minute();
  card().up();
  change();
  await takes.takeQuestions();
  expect([h.onScreen, h.shown]).toEqual(['', shown]);
  await wait(120);
  expect(h.own).toEqual([]);
  expect(cards()[0]).toMatchObject({ status: 'pending' });
  expect(cards()[0].take).not.toHaveProperty('why');
});
test('the minute stands still under the mouse, and begins anew once it is gone', async () => {
  await minute();
  card().up();
  await wait(50);
  card().held(true);
  expect(h.ends.at(-1)).toBeNull();
  await wait(300);
  expect(h.own).toEqual([]);
  card().held(false);
  expect(h.ends.at(-1)).toBe(Date.now() + 60_000);
  await wait(59);
  expect(h.own).toEqual([]);
  await wait(2);
  expect(h.own).toHaveLength(1);
});
test('the mouse left on it for ten minutes: the card goes, and comes back with a minute of its own', async () => {
  await minute();
  card().up();
  card().held(true);
  await wait(601);
  expect([h.onScreen, h.own.length]).toEqual(['', 0]);
  await takes.takeQuestions();
  expect([h.onScreen, h.minutes.length]).toEqual(['1', 2]);
  await wait(120);
  expect(h.own).toEqual([]);
  card().up();
  await wait(61);
  expect(h.own).toHaveLength(1);
});
test.each<[string, () => void, () => void]>([...HELD.slice(0, 4), ['with an app on the full screen', () => { h.full = true; }, () => { h.full = false; }]])('%s the minute does not end in a send; after it a new one begins', async (_when, hold, free) => {
  await minute();
  card().up();
  await wait(20);
  hold();
  await wait(41);
  expect([h.own.length, h.onScreen, h.shown]).toEqual([0, '', []]);
  await takes.takeQuestions();
  expect(h.onScreen).toBe('');
  free();
  await takes.takeQuestions();
  expect([h.onScreen, h.minutes.length]).toEqual(['1', 2]);
  card().up();
  await wait(59);
  expect(h.own).toEqual([]);
  await wait(2);
  expect(h.own).toHaveLength(1);
});
test('a call begun during the minute takes the card away at the next look', async () => {
  await minute();
  card().up();
  h.call = true;
  await takes.takeQuestions();
  expect([h.onScreen, h.state.takes.count['post stopped']]).toEqual(['', undefined]);
});
test('«Не надсилати»: it does not go, also in the last second, and never later; the answer stays in «Відповіді»', async () => {
  await minute();
  card().up();
  await wait(30);
  card().stop();
  await wait(61);
  expect([h.own.length, h.onScreen, h.shown, cards()[0].status, today()]).toEqual([0, '', [], 'pending', 'seen 1, in 1, marked 1, looks 1, cards 1, stopped 1']);
  now(4);
  post(Q, 0, 'marko');
  await walk(4, 5);
  card().up();
  const { thread } = await import('../src/store'), c = card();
  vi.spyOn(await import('../src/store'), 'thread').mockImplementationOnce(async (...a) => { c.stop(); return thread(...a); }); // the minute is over, the last look goes on
  await wait(61);
  await walk(7, 12);
  expect([h.own.length, h.minutes.length, h.onScreen, h.state.takes.count['post stopped']]).toEqual([0, 2, '', 2]);
});
test('«Надіслати зараз»: at once, with the words shown, in a call too; pressed as the minute ends, it goes once', async () => {
  await minute();
  card().up();
  h.call = true;
  await card().now();
  expect(h.own).toMatchObject([{ n: '1', words: card().words }]);
  h.call = false;
  now(3);
  post(Q, 0, 'marko');
  await walk(3, 4);
  card().up();
  await wait(59.9);
  await Promise.all([wait(0.2), card().now(), card().now()]);
  await wait(120);
  expect(h.own.map(o => o.n)).toEqual(['1', '2']);
});
test.each<[string, (d: any) => void]>([
  ['changed', d => { d.text = 'Так задумано, але гляну.'; }], ['sent', d => { d.status = 'sent'; }], ['dismissed', d => { d.status = 'rejected'; }], ['on its way', () => { h.sending = '1'; }],
  ['put off', d => { d.remindAt = Date.now() + 60 * MIN; }], ['given to the AI for variants', d => { d.busy = true; }], ['with variants of the AI', d => { d.variants = ['Так.']; }],
])('taken up in «Відповіді» during the minute (%s): it does not go by itself', async (_what, change) => {
  await minute();
  card().up();
  change(cards()[0]);
  await wait(61);
  await walk(4, 6);
  expect([h.own.length, h.onScreen, h.minutes.length]).toEqual([0, '', 1]);
});
test('two answers at once: one card at a time, the second with a minute of its own', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  post(Q, 1); post(Q, 1, 'marko');
  await walk(0, 1);
  expect([looked(), h.minutes.map(m => m.n)]).toEqual([2, ['1']]);
  card().up();
  await wait(61);
  expect([h.own.map(o => o.n), h.minutes.map(m => m.n)]).toEqual([['1'], ['1', '2']]);
  await wait(120);
  expect(h.own).toHaveLength(1);
  card().up();
  await wait(61);
  expect(h.own.map(o => o.n)).toEqual(['1', '2']);
});
test('a restart during the minute: the user sends, the card says why', async () => {
  await minute();
  h.state.takes = JSON.parse(h.disk);
  await restart();
  await walk(2, 4);
  expect([h.own.length, h.minutes.length, h.shown, cards()[0].take.why]).toEqual([0, 1, ['1'], 'restart']);
});
test('asked further under its answer: a card for the user, no mark and no second answer by itself; Claude reads the whole thread, the question by its number', async () => {
  const mid = await minute();
  card().up();
  await wait(61);
  now(3);
  const more = reply(mid, 'olena', 'А чому тоді в іншому чеку ціна є?');
  await walk(3, 12);
  expect(h.asked).toHaveLength(3);
  expect(h.asked[2].prompt).toContain('А чому тоді');
  expect([looked(), h.marks.length, h.minutes.length, h.own.length, h.shown]).toEqual([2, 1, 1, 1, ['2']]);
  expect(h.looks[1]).toMatchObject({ question: more, second: false });
  expect(h.looks[1].lines.map(l => [l.mine, l.id])).toEqual([[false, undefined], [true, undefined], [true, undefined], [false, more]]);
  expect(cards()[1]).toMatchObject({ post: mid, last: 'Олена Приклад: А чому тоді в іншому чеку ціна є?', since: Number(more) });
});
test('the answer by itself in the thread closes no card of Soroka\'s there', async () => {
  only(CH);
  const mid = post(Q, 90), waits = pending();
  reply(mid, 'me', `${HEAD()}\nТак задумано.`);
  await walk(0, 1);
  expect(waits.status).toBe('pending');
});

// ---------- group chats ----------
const chat = (who: string, text: string, ago = 0, more: Partial<M> = {}) => say(G, text, ago, { title: 'Команда проєкту', type: 'group', author: PEOPLE[who], from: `8:${who}`, mine: who === 'me', ...more });
test('a question in a group chat: one person\'s messages together, looked into 5 minutes later; the card quotes it', async () => {
  only(G);
  chat('marko', 'Старе про відпустки', 300);
  chat('marko', 'Усім доброго ранку, колеги!', 30); chat('petro', 'І вам доброго ранку, друзі', 29);
  h.known = h.known!.filter(id => id !== '8:petro');
  now(1);
  const mid = chat('olena', 'Привіт, є питання по касі'), asks = chat('olena', Q), more = chat('olena', 'Це каса 3');
  await walk(1, 5);
  expect(h.asked.filter(a => a.prompt.includes(Q))).toHaveLength(1);
  expect(looked()).toBe(0);
  await walk(6, 9);
  expect(h.looks).toMatchObject([{ title: 'Команда проєкту', question: mid, second: false }]);
  expect(h.looks[0].lines.map(l => l.text)).toEqual(['Усім доброго ранку, колеги!', 'Привіт, є питання по касі', Q, 'Це каса 3']); // the talk around it, nobody from outside
  expect(cards()).toMatchObject([{ chatId: G, title: 'Команда проєкту', to: expect.stringContaining('Команда проєкту'), last: `Олена Приклад: Привіт, є питання по касі\n${Q}\nЦе каса 3`, quote: { id: asks, who: 'Олена Приклад' }, since: Number(more), preview: 'Це каса 3' }]);
  expect(cards()[0]).not.toHaveProperty('post');
  expect(today()).toBe('seen 2, in 1, looks 1, cards 1'); // somebody from outside answered the morning's greeting
  expect(h.logs.join()).toContain('a group message');
});
test.each<[string, () => void]>([
  ['a few words', () => { chat('olena', 'Привіт!'); }],
  ['the user\'s own', () => { chat('me', Q); }],
  ['from outside', () => { chat('petro', Q); h.known = ['8:me', '8:olena']; }],
  ['by an author Teams does not name', () => { chat('olena', Q, 0, { from: undefined }); }],
  ['of a person on «Не в ШІ»', () => { chat('olena', Q); h.settings.aiSkip = 'Олена'; }],
  ['in a chat on «Не в ШІ»', () => { chat('olena', Q); h.settings.aiSkip = 'проєкту'; }],
  ['of a person muted in the notifications', () => { chat('olena', Q); h.settings.muteFrom = 'Олена'; }],
  ['answered by the user', () => { chat('olena', Q, 1); chat('me', 'Так і має бути'); }],
  ['written before the chat was added', () => { chat('olena', Q, 5); h.state.takes.on[G] = NOON - 4 * MIN; }],
  ['31 minutes old', () => { chat('olena', Q, 31); chat('marko', 'Ок'); }],
])('a group\'s message not taken, and no AI sees it: %s', async (_what, set) => {
  only(G);
  set();
  await walk(0, 7);
  expect([h.asked.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('two people ask at once: two questions; what one adds while theirs waits is theirs; each once', async () => {
  only(G);
  const a = chat('olena', Q), b = chat('marko', 'А чому знижка не рахується двічі?');
  await walk(0, 1);
  chat('olena', 'Дивився в касі номер три, там так само');
  await walk(2, 3);
  expect(h.asked).toHaveLength(2);
  expect(h.state.takes.items.map((i: any) => [i.mid, i.from])).toEqual([[a, '8:olena'], [b, '8:marko']]);
});
test('a chat that is mostly talk: twenty messages an hour are sorted, the rest cost nothing', async () => {
  only(G);
  h.says = () => 'no';
  for (let n = 0; n < 25; n++) { now(n * 2); chat(n % 2 ? 'olena' : 'marko', `Розмова про справи номер ${n}`); await takes.takeQuestions(); }
  expect(h.asked).toHaveLength(20);
  now(110);
  chat('iryna', 'Розмова про справи через годину');
  await takes.takeQuestions(); await takes.takeQuestions();
  expect(h.asked).toHaveLength(21);
});
test('the mark in a group chat has its own words and quotes the question; other questions there are not stopped by it', async () => {
  only(G); set(G, 'mark'); alive();
  chat('olena', 'Привіт, є питання по касі', 0.1);
  const a = chat('olena', Q, 0.1), b = chat('marko', 'А чому знижка не рахується двічі?', 0.1);
  await walk(0, 0);
  expect(h.marks).toMatchObject([{ id: G, text: t('chat.taken'), quote: { id: a } }, { id: G, text: t('chat.taken'), quote: { id: b } }]);
  await walk(1, 3);
  expect([h.marks.length, h.shown, h.backs]).toEqual([2, ['1', '2'], []]);
  expect(cards()).toMatchObject([{ quote: { id: a }, take: { marked: NOON } }, { quote: { id: b }, take: { marked: NOON } }]);
});
test('in a group chat the mark taken back is the one that quotes the question somebody took first; one that quotes none stays', async () => {
  only(G); set(G, 'mark'); alive();
  chat('olena', `${Q} ${'Дуже довго пояснюю. '.repeat(20)}`, 0.1); chat('marko', 'А чому знижка не рахується двічі?', 0.1);
  await walk(0, 0);
  const msgs = h.talks[G].msgs, [first, second] = msgs.filter(m => m.mine);
  second.id = String(Number(second.id) + 500);
  msgs.splice(msgs.indexOf(second), 0, before('Беру', Number(first.id) + 100, 'iryna'));
  await walk(1, 3);
  expect([h.backs, h.shown, cards()[0].last]).toEqual([[[G, second.id]], ['1'], expect.stringContaining(Q)]);
  h.backs.length = 0;
  now(4);
  chat('iryna', 'А чому округлення вниз у чеку?', 0.1);
  await walk(4, 4);
  const own = msgs.at(-1)!;
  Object.assign(own, { quote: undefined, replyTo: undefined });
  msgs.splice(-1, 0, before('Беру', Number(own.id) - 1));
  await walk(5, 7);
  expect([h.marks.length, h.backs, h.shown]).toEqual([3, [], ['1', '2']]);
});
test('in a group chat the mark quotes the asker, not who asked back meanwhile, and is known again by it', async () => {
  only(G); set(G, 'mark'); alive();
  const mid = chat('olena', 'Не друкується чек повернення на касі', 0.3);
  chat('marko', 'А на якій касі це?', 0.1);
  await walk(0, 0);
  expect(h.marks.map(m => m.quote.id)).toContain(mid);
  const own = h.talks[G].msgs.find(m => m.mine && m.replyTo === 'Олена Приклад')!;
  h.talks[G].msgs.splice(-2, 0, before('Беру', Number(own.id) - 1, 'iryna', { replyTo: 'Олена Приклад' }));
  await wait(7);
  expect(h.backs).toEqual([[G, own.id]]);
});
test.each<Does>([undefined, 'mark', 'own'])('in a group chat a colleague took it (%s): what the asker adds is theirs too; later in that hour a card at most', async does => {
  only(G); if (does) { set(G, does); alive(); verdict('ok'); }
  h.settings.takeChannels = (h.settings.takeChannels as object[]).map(c => ({ ...c, wait: 60 }));
  chat('olena', Q); chat('marko', 'Беру');
  await walk(0, 1);
  chat('olena', 'Це на касі 3, у чеку повернення ціна 0');
  await walk(2, 8);
  chat('olena', 'І на касі 4 сьогодні те саме, ціна 0');
  await walk(9, 15);
  expect([h.marks.length, looked(), cards().length]).toEqual([0, 0, 0]);
  await walk(16, 30);
  chat('olena', 'А чому округлення вниз у чеку?');
  await walk(31, 35);
  expect([h.marks.length, looked(), cards().length]).toEqual([0, 1, 1]);
});
test('in a group chat what the asker adds after the mark was taken back is theirs who took it', async () => {
  only(G); set(G, 'own'); alive(); verdict('ok');
  chat('olena', Q, 0.1);
  await walk(0, 0);
  const own = h.talks[G].msgs.at(-1)!;
  h.talks[G].msgs.splice(-1, 0, before('Беру', Number(own.id) - 1));
  await wait(7);
  expect(h.backs).toEqual([[G, own.id]]);
  now(2);
  chat('olena', 'Це на касі 3, у чеку повернення ціна 0');
  await walk(2, 8);
  expect([h.marks.length, looked(), cards().length]).toEqual([1, 0, 0]);
});
test.each<Does>([undefined, 'mark', 'own'])('in a group chat people talk of other things (%s): the question is not lost, nothing is written, Claude tells whether it was answered', async does => {
  only(G); if (does) { set(G, does); alive(); verdict('ok'); }
  h.settings.takeChannels = (h.settings.takeChannels as object[]).map(c => ({ ...c, wait: 60 }));
  chat('olena', Q); chat('marko', 'Завтра о десятій мітинг по релізу');
  h.says = p => (p.includes(Q) && !p.includes('Марко Тест: Завтра') ? 'code' : 'no');
  await walk(0, 3);
  expect([h.marks.length, h.looks.map(l => l.second), h.shown]).toEqual([0, [true], ['1']]);
  h.look = async () => ({ adds: false });
  now(10);
  chat('iryna', 'Чому в іншому чеку знижка двічі?'); chat('marko', LONG);
  h.says = p => (/знижка двічі\?\n>>>/.test(p) ? 'code' : 'no');
  await walk(10, 13);
  expect([looked(), h.shown, h.logs.filter(l => l.includes('no card: nothing to add')).length]).toEqual([2, ['1'], 1]);
});
test('in a group chat somebody wrote of another thing during the look: the answer is not thrown away; «taken»: it is', async () => {
  only(G);
  chat('olena', Q);
  h.look = async () => { chat('marko', 'Завтра о десятій мітинг по релізу'); return {}; };
  h.says = p => (p.includes('мітинг') ? 'no' : 'code');
  await walk(0, 6);
  expect([looked(), h.shown]).toEqual([1, ['1']]);
  h.look = async () => { chat('marko', 'Беру'); return {}; };
  now(20);
  chat('iryna', 'А чому знижка не рахується двічі?');
  h.says = p => (p.includes('двічі') ? 'code' : 'no');
  await walk(20, 27);
  expect([looked(), h.shown]).toEqual([2, ['1']]);
});
test.each<[string, Partial<M>]>([['as it is', {}], ['with the question quoted', { replyTo: 'Олена Приклад', quote: Q }]])('in a group chat the user typed «taken» themselves, %s: no second one, no look', async (_what, more) => {
  only(G); set(G, 'mark'); alive();
  h.settings.takeChannels = (h.settings.takeChannels as object[]).map(c => ({ ...c, wait: 60 }));
  chat('olena', Q);
  await walk(0, 0);
  chat('me', t('chat.taken'), 0, more);
  await walk(1, 4);
  expect([h.marks.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('a mark that came second does not wait for the long looks of others', async () => {
  h.settings.takeChannels = [...h.settings.takeChannels as object[], entry(CH)]; h.state.takes.on[CH] = NOON - 180 * MIN; set(CH, 'mark'); alive();
  const mid = post(Q, 0.5);
  say('olena', Q);
  say('marko', 'А чому знижка не рахується двічі?');
  let n = 0;
  h.look = async () => { if (!n++) { const own = h.posts[CH][mid].at(-1)!; h.posts[CH][mid].splice(1, 0, before('Беру', Number(own.id) - 400)); now(0.5); } return {}; };
  const { length } = h.looks;
  await takes.takeQuestions();
  expect([length, looked(), h.backs.length]).toEqual([0, 2, 1]);
});
test('nothing to quote in the group chat: no mark there', async () => {
  only(G); set(G, 'mark'); alive();
  chat('olena', Q);
  const none = vi.spyOn(await import('../src/quotes'), 'quoteBy').mockResolvedValue(undefined);
  await walk(0, 2);
  none.mockRestore();
  expect([h.marks.length, cards()[0].take.unmarked]).toEqual([0, 'no']);
});
test('the answer by itself in a group chat; the same person\'s next question within the hour is the user\'s', async () => {
  only(G); set(G, 'own'); alive(); verdict('ok');
  const mid = chat('olena', Q);
  await walk(0, 1);
  expect(h.minutes).toHaveLength(1);
  card().up();
  await wait(61);
  expect(h.own).toMatchObject([{ words: `${HEAD()}\nТак задумано.` }]);
  expect(cards()[0]).toMatchObject({ status: 'sent', quote: { id: mid } });
  now(4);
  chat('olena', 'А чому тоді в іншому чеку ціна є?');
  await walk(4, 9);
  expect([h.marks.length, h.minutes.length, h.shown]).toEqual([1, 1, ['2']]);
  now(70);
  chat('olena', 'А чому округлення вниз у чеку?');
  await walk(70, 72);
  expect([h.marks.length, h.minutes.length]).toEqual([2, 2]);
});
test('in a one-on-one nothing is written by itself, whatever the settings say', async () => {
  only('olena');
  h.settings.takeChannels = [{ id: 'olena', title: 'Олена Приклад', does: 'own' }];
  verdict('ok');
  say('olena', Q);
  await walk(0, 3);
  expect([h.marks.length, h.minutes.length, h.shown]).toEqual([0, 0, ['1']]);
});

// ---------- the setting, the chat and the limits are looked at again right before each write ----------
test('a call that begins while the AI sorts holds the mark back; after it the mark goes, but not more than an hour late', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.says = () => { h.call = true; return 'code'; };
  post(Q);
  await walk(0, 1);
  expect(h.marks).toEqual([]);
  h.call = false;
  await walk(2, 2);
  expect(h.marks).toHaveLength(1);
  h.says = () => { h.call = true; return 'code'; };
  now(3);
  post(Q, 0, 'marko');
  await walk(3, 3);
  h.call = false;
  await walk(64, 64);
  expect(h.marks).toHaveLength(1);
  expect(h.logs.join()).toContain('a post is left');
});
test('«Не в ШІ» set while the AI sorts: nothing is written there', async () => {
  only(CH); set(CH, 'own'); alive();
  h.says = () => { h.settings.aiSkip = 'каси'; return 'code'; };
  post(Q);
  await walk(0, 3);
  expect([h.marks.length, looked(), cards().length]).toEqual([0, 0, 0]);
});
test('two questions at once and one more look a day: one is marked, the other gets nothing', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.settings.takePerDay = '1';
  post(Q, 1); post(Q, 1, 'marko');
  await walk(0, 3);
  expect([h.asked.length, h.marks.length, looked(), h.shown]).toEqual([2, 1, 1, ['1']]);
  expect(h.logs.join()).toContain('over the limit (day)');
});
test('raised to «answer by itself» after the mark: what was taken before stays the user\'s to send', async () => {
  only(CH); set(CH, 'mark'); alive(); verdict('ok');
  post(Q);
  await walk(0, 0);
  set(CH, 'own');
  await walk(1, 3);
  expect([h.minutes.length, h.shown, h.asked.length]).toEqual([0, ['1'], 1]);
});
test.each<[string, (mid: string) => unknown, object]>([
  ['somebody answered', mid => reply(mid, 'marko', LONG), { others: [{ who: 'Марко Тест' }] }],
  ['somebody said they are at it', mid => reply(mid, 'marko', 'Беру, дивлюсь'), { why: 'written' }],
])('after the mark, before the look, %s: the user\'s to send', async (what, change, take) => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  const mid = post(Q);
  await walk(0, 0);
  change(mid);
  await walk(1, 4);
  expect([h.minutes.length, h.shown]).toEqual([0, ['1']]);
  expect(cards()[0].take).toMatchObject(take);
  if (what === 'somebody answered') expect(cards()[0].take).not.toHaveProperty('why');
});
test('the user wrote there during the look, though what came after could not be read: no card', async () => {
  only(CH);
  const mid = post(Q);
  h.look = async () => { reply(mid, 'me', 'Гляну сам'); return {}; };
  const none = vi.spyOn(await import('../src/store'), 'postThread').mockResolvedValue(null as any);
  await walk(0, 6);
  none.mockRestore();
  expect([looked(), cards().length]).toEqual([1, 0]);
});
test('a call begun during the look: no minute till it is over', async () => {
  h.look = async () => { h.call = true; return {}; };
  await minute();
  expect([looked(), h.minutes.length, h.shown]).toEqual([1, 0, []]);
  h.call = false;
  await walk(2, 2);
  expect(h.minutes).toHaveLength(1);
});
test.each<[string, (mid: string) => unknown, string[]]>([
  ['the answer is the user\'s to send now', () => set(CH, 'mark'), ['1']],
  ['the channel is removed', () => { h.settings.takeChannels = []; }, []],
  ['given to the agent', async mid => (await import('../src/later')).handed(`post:${CH}/${mid}`), []],
])('as its last look goes on, %s: it does not go', async (_what, change, shown) => {
  const mid = await minute(), store = await import('../src/store'), { thread } = store;
  card().up();
  const late = vi.spyOn(store, 'thread').mockImplementationOnce(async (...a) => { await change(mid); return thread(...a); });
  await wait(61);
  late.mockRestore();
  expect([h.own.length, h.onScreen, h.shown, cards()[0].status]).toEqual([0, '', shown, 'pending']);
});
test('while it is being sent nothing takes the card away or stops it: a call, the settings, the mouse, «Не надсилати»', async () => {
  await minute();
  let sent = (_: boolean) => {};
  h.goes = () => new Promise(r => { sent = r; });
  card().up();
  await wait(61);
  expect(h.own).toHaveLength(1);
  const ends = h.ends.length;
  card().held(true); card().held(false);
  card().stop();
  h.call = true;
  await takes.takeQuestions();
  h.call = false;
  set(CH, 'mark');
  await takes.takeQuestions();
  expect([h.ends.length, h.onScreen, h.minutes.length, h.shown, h.state.takes.count['post stopped']]).toEqual([ends, '1', 1, [], undefined]);
  sent(true);
  await wait(1);
  expect([h.onScreen, h.shown, cards()[0].status, h.own.length, h.state.takes.count['post own']]).toEqual(['', [], 'sent', 1, 1]);
});
test('a card taken away for a call leaves nothing behind: the next one has its whole minute, the old one\'s mouse does not touch it', async () => {
  await minute();
  const old = card();
  old.up();
  await wait(50);
  h.call = true;
  await takes.takeQuestions();
  h.call = false;
  await takes.takeQuestions();
  expect(h.minutes).toHaveLength(2);
  await wait(15); // behind another card, not seen yet
  expect(h.own).toEqual([]);
  card().up();
  const ends = h.ends.length;
  old.held(true);
  expect(h.ends).toHaveLength(ends);
  await wait(59);
  expect(h.own).toEqual([]);
  await wait(2);
  expect(h.own).toHaveLength(1);
});
test('two answers wait: one card at a time also when the first is stopped as the watcher looks; one changed in «Відповіді» meanwhile gets no minute', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  post(Q, 1); post(Q, 1, 'marko'); post(Q, 1, 'iryna');
  await walk(0, 1);
  card().up();
  const looks = takes.takeQuestions();
  card().stop();
  await looks;
  expect(h.minutes.map(m => m.n)).toEqual(['1', '2']);
  cards()[2].text = 'Так задумано, але гляну.';
  card().up();
  await wait(61);
  await walk(3, 4);
  expect([h.minutes.map(m => m.n), h.own.map(o => o.n)]).toEqual([['1', '2'], ['2']]);
});
test('«Взяв у роботу» the user typed themselves under a post Soroka did not mark: they are at it', async () => {
  only(CH);
  const mid = post(Q);
  await walk(0, 1);
  reply(mid, 'me', TAKEN);
  await walk(2, 7);
  expect([looked(), cards().length]).toEqual([0, 0]);
});
test('a colleague\'s message that begins as Soroka\'s answers do is a colleague\'s', async () => {
  only(CH);
  set(CH, 'mark'); alive();
  const mid = post(Q);
  await walk(0, 0);
  reply(mid, 'marko', `${HEAD()}\n${LONG}`);
  await walk(1, 1);
  expect(h.looks).toMatchObject([{ second: true }]);
});
test('asked further under an answered post while another post of theirs waits: both are taken', async () => {
  const mid = await minute();
  card().up();
  await wait(61);
  now(3);
  post('Чому знижка не рахується двічі?');
  await walk(3, 3);
  reply(mid, 'olena', 'А чому тоді в іншому чеку ціна є?');
  await takes.takeQuestions();
  expect(h.asked.at(-1)!.prompt).toContain('А чому тоді');
});

// ---------- the same in group chats ----------
test('one person\'s question waits, another asks: a question of its own', async () => {
  only(G);
  chat('olena', Q);
  await walk(0, 1);
  chat('marko', 'А чому знижка не рахується двічі?');
  await walk(2, 2);
  expect(h.state.takes.items.map((i: any) => i.from)).toEqual(['8:olena', '8:marko']);
});
test('one person\'s messages 12 minutes apart are two questions', async () => {
  only(G);
  const a = chat('olena', Q, 14), b = chat('olena', 'А чому знижка не рахується двічі?', 2);
  await walk(0, 0);
  expect(h.state.takes.items.map((i: any) => i.mid)).toEqual([a, b]);
});
test('a chat of a meeting is taken as a group; the AI that sorts does not get what came after the question', async () => {
  only(G);
  chat('olena', Q, 1);
  chat('marko', 'Привіт усім', 0, { type: 'meeting' } as object);
  h.talks[G].type = 'meeting';
  await walk(0, 0);
  expect(h.asked).toHaveLength(1);
  expect(h.asked[0].prompt).toContain(Q);
  expect(h.asked[0].prompt).not.toContain('Привіт усім');
});
test('an answer that goes to one while another\'s question is looked into is not the user\'s word there', async () => {
  only(G); set(G, 'own'); alive(); verdict('ok');
  chat('olena', Q);
  h.look = async () => { chat('me', `${HEAD()}\nПро інше.`); return {}; };
  await walk(0, 1);
  expect([h.minutes.length, cards().length]).toEqual([1, 1]);
});
test('a hundred messages came in the call after the mark: Claude still reads the question', async () => {
  only(G); set(G, 'mark'); alive();
  chat('olena', Q);
  await walk(0, 0);
  h.call = true;
  now(20);
  for (let n = 0; n < 110; n++) chat('marko', `ага ${n}`);
  await walk(20, 21);
  h.call = false;
  await walk(22, 22);
  expect(h.looks[0].lines[0].text).toBe(Q);
});
test('how lively another chat is does not matter', async () => {
  only(G);
  h.state.takes.items = Array.from({ length: 25 }, (_, n) => ({ key: `k${n}`, place: 'common', conv: OTHER, mid: String(n), at: NOON, from: '8:x', step: 'done' }));
  chat('olena', Q);
  await walk(0, 0);
  expect(h.asked).toHaveLength(1);
});
test.each([
  ['the message that asks', ['Це після оновлення каси номер три у вівторок зранку', 'Чому ціна 0 грн?'], 1],
  ['else the longest', ['Не рахується', 'Не рахується знижка в чеку повернення після оновлення', 'Глянь, будь ласка'], 1],
])('the quote is %s; the card names the chat', async (_what, said, n) => {
  only(G);
  const ids = said.map(s => chat('olena', s));
  await walk(0, 6);
  expect(cards()).toMatchObject([{ quote: { id: ids[n] }, to: t('agent.toMany', { title: 'Команда проєкту' }) }]);
});
test('Soroka\'s words to one person after another\'s question are not the user\'s; the hour after an answer is that person\'s alone', async () => {
  only(G); set(G, 'own'); alive(); verdict('ok');
  chat('olena', Q);
  await walk(0, 1);
  card().up();
  const b = chat('marko', 'А чому знижка не рахується двічі?');
  h.goes = async () => { chat('me', h.own.at(-1)!.words); return true; };
  await card().now(); // what Marko wrote came after the question: the user's to send
  expect(h.own).toEqual([]);
  chat('me', `${HEAD()}\nТак задумано.`);
  h.state.takes.items[0].answered = Date.now();
  await walk(2, 2);
  expect(h.marks.map(m => m.quote.id)).toEqual([h.state.takes.items[0].mid, b]);
});

// ---------- after the review of 2026-12-31 ----------
// The queue of the work with Teams (teamsWindow.ts withTeams) held: what is to be written waits there; the function given back lets it go on
const queued = () => {
  let on = () => {};
  h.queue = () => new Promise<void>(r => { on = r; });
  return async () => { h.queue = async () => {}; on(); await wait(1); };
};
test.each<[string, (mid: string) => unknown, string[], string?]>([
  ['the user presses «Не надсилати»', () => card().stop(), []],
  ['the user changes it in «Відповіді»', () => { cards()[0].text = 'Так задумано, але гляну.'; }, []],
  ['the user writes there', mid => reply(mid, 'me', 'Гляну сам'), []],
  ['a call begins', () => { h.call = true; }, []],
  ['a colleague writes', mid => reply(mid, 'marko', 'Беру'), ['1'], 'written'],
  ['the channel is lowered', () => set(CH, 'mark'), ['1']],
])('the answer waits for its turn with Teams, and %s: it does not go', async (_what, change, shown, why) => {
  const mid = await minute(), on = queued();
  card().up();
  await wait(61);
  expect([h.own.length, h.onScreen]).toEqual([0, '1']);
  await change(mid);
  await on();
  expect([h.own.length, h.onScreen, h.shown, cards()[0].take.why]).toEqual([0, '', shown, why]);
  expect(h.state.takes.items[0]).not.toHaveProperty('answered');
});
test.each<[string, (mid: string) => unknown]>([
  ['a colleague takes it', mid => reply(mid, 'marko', 'Беру')],
  ['the user writes there', mid => reply(mid, 'me', 'Гляну')],
  ['the channel is lowered', () => set(CH, undefined)],
  ['it is given to the agent', async mid => (await import('../src/later')).handed(`post:${CH}/${mid}`)],
])('the mark waits for its turn with Teams, and %s: it is not written', async (_what, change) => {
  only(CH); set(CH, 'mark'); alive();
  const mid = post(Q), on = queued(), run = takes.takeQuestions();
  await wait(1);
  await change(mid);
  await on();
  await run;
  await walk(1, 3);
  expect(h.marks).toEqual([]);
  expect(h.state.takes.items[0]).not.toHaveProperty('marked');
  expect(h.state.takes.items[0]).not.toHaveProperty('unmarked');
});
test('the mark waits for its turn as a call begins: it goes after the call, once', async () => {
  only(CH); set(CH, 'mark'); alive();
  post(Q);
  const on = queued(), run = takes.takeQuestions();
  await wait(1);
  h.call = true;
  await on();
  await run;
  expect(h.marks).toEqual([]);
  h.call = false;
  await walk(2, 5);
  expect([h.marks.length, looked()]).toEqual([1, 1]);
});

test('an answer to a question more than an hour old does not go by itself: after an absence, nor as its minute ends', async () => {
  await minute();
  h.idle = 'locked';
  card().up();
  await wait(61);
  await walk(3, 60);
  h.idle = 'active';
  await walk(61, 62);
  expect([h.own.length, h.minutes.length, h.onScreen, h.shown, cards()[0].take.why]).toEqual([0, 1, '', ['1'], 'late']);
  now(70);
  post(Q, 58.5, 'marko');
  h.state.takes.on[CH] = NOON;
  await walk(70, 71);
  expect(h.minutes).toHaveLength(2);
  card().up();
  await wait(61);
  expect([h.own.length, h.shown, cards()[1].take.why]).toEqual([0, ['1', '2'], 'late']);
});
test('the computer slept through the minute: it begins anew, nothing goes as it wakes', async () => {
  await minute();
  card().up();
  await wait(30);
  now(20); // the clock went on, the timer did not
  await wait(31);
  expect([h.own.length, h.onScreen]).toEqual([0, '']);
  await takes.takeQuestions();
  expect(h.minutes).toHaveLength(2);
  card().up();
  await wait(61);
  expect(h.own).toHaveLength(1);
});
test('«Не в ШІ» set during the look: the second AI is not asked, the answer is the user\'s to send', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  h.look = async () => { h.settings.aiSkip = 'каси'; return {}; };
  post(Q);
  await walk(0, 3);
  expect([h.asked.length, h.minutes.length, h.shown]).toEqual([1, 0, ['1']]);
});
test('«Не в ШІ» set during the minute: it does not go, the answer is the user\'s to send', async () => {
  await minute();
  card().up();
  h.settings.aiSkip = 'Олена';
  await wait(61);
  expect([h.own.length, h.onScreen, h.shown]).toEqual([0, '', ['1']]);
});
test.each<[string, () => void]>([
  ['is among its people', () => { h.members[G] = ['8:me', '8:olena', '8:guest']; }],
  ['may be there: Teams has not loaded its people yet, only the user', () => { h.members[G] = ['8:me']; }],
  ['wrote there lately', () => { chat('petro', 'Дякую, колеги, все працює', 200); }],
])('somebody from outside %s: in that group chat Soroka writes nothing by itself, the answer comes as a card', async (_what, set_) => {
  h.known = ['8:me', '8:olena', '8:marko'];
  only(G); set(G, 'own'); alive(); verdict('ok');
  set_();
  chat('olena', Q);
  await walk(0, 7);
  expect([h.marks.length, h.minutes.length, h.shown]).toEqual([0, 0, ['1']]);
  expect(h.logs.filter(l => l.includes('somebody from outside is there'))).toHaveLength(1);
});
test('somebody from outside added during the minute: the answer does not go into that group chat', async () => {
  only(G); set(G, 'own'); alive(); verdict('ok');
  h.members[G] = ['8:me', '8:olena'];
  chat('olena', Q);
  await walk(0, 1);
  card().up();
  h.members[G].push('8:guest');
  await wait(61);
  expect([h.own.length, h.onScreen, h.shown]).toEqual([0, '', ['1']]);
});
test('one mark an hour for a person in a group chat: what they ask further is most likely about the same, and gets a card only', async () => {
  only(G); set(G, 'mark'); alive();
  chat('olena', Q);
  await walk(0, 2);
  expect([h.marks.length, h.shown]).toEqual([1, ['1']]);
  now(5);
  chat('olena', 'І в іншому чеку теж ціна нуль');
  await walk(5, 11);
  expect([h.marks.length, h.shown]).toEqual([1, ['1', '2']]);
  now(70);
  chat('olena', 'А чому округлення вниз у чеку?');
  await walk(70, 70);
  expect(h.marks).toHaveLength(2);
  h.state.takes.items = [{ ...h.state.takes.items.at(-1), answered: NOON + 125 * MIN, step: 'done' }]; // the hour is counted from the answer, if there was one
  now(140);
  chat('olena', 'А чому тоді ПДВ окремо?');
  await walk(140, 140);
  expect(h.marks).toHaveLength(2);
});
test('a restart in the middle of a look after the mark: no second look, but the card comes, an answer was promised', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  let cut = () => {};
  const begun = new Promise<void>(r => { cut = r; });
  h.look = () => new Promise(() => { cut(); });
  post(Q);
  await walk(0, 0);
  now(1);
  void takes.takeQuestions();
  await begun;
  h.state.takes = JSON.parse(h.disk);
  await restart();
  h.look = async () => ({});
  await walk(2, 5);
  expect([h.marks.length, looked(), h.minutes.length, h.shown]).toEqual([1, 1, 0, ['1']]);
  expect(cards()).toMatchObject([{ text: '', take: { why: 'failed', marked: NOON } }]);
});
test('a mark whose look had to wait for more than a day: the card comes all the same; what was not promised is forgotten', async () => {
  only(CH); set(CH, 'mark'); alive();
  post(Q);
  await walk(0, 0);
  h.state.takes.items.push(item({ key: 'chat:y', conv: CH, mid: '5', step: 'wait', place: 'common' }));
  h.idle = 'locked';
  now(26 * 60);
  await takes.takeQuestions();
  h.idle = 'active';
  h.settings.presenceDays = [0, 1, 2, 3, 4, 5, 6];
  await walk(26 * 60 + 1, 26 * 60 + 2);
  expect([looked(), h.shown, h.state.takes.items.length]).toEqual([1, ['1'], 0]); // both forgotten once it is done
});
test('the card of a promised answer waits for the user more than a day', async () => {
  only(CH);
  post(Q, 90);
  const card = pending({ at: NOON - 25 * 60 * MIN });
  card.take.marked = NOON - 25 * 60 * MIN;
  await walk(0, 1);
  expect(card.status).toBe('pending');
});
test('a link in the answer: the user\'s to send; so is one to a question whose pictures Claude did not see', async () => {
  h.look = async () => ({ answer: 'Дивись https://x.example.test/a' });
  await minute();
  expect([h.minutes.length, h.asked.length, h.shown, cards()[0].take.why]).toEqual([0, 1, ['1'], 'link']);
  h.look = async () => ({});
  now(3);
  post(Q, 0, 'marko', { images: ['x'] });
  await walk(3, 4);
  expect([h.minutes.length, h.asked.length, h.shown]).toEqual([0, 2, ['1', '2']]);
  expect(cards()[1].take).toMatchObject({ pictures: 1 });
  expect(cards()[1].take).not.toHaveProperty('why');
});
test('one taken up in «Відповіді» while its card was away does not hold the others back', async () => {
  only(CH); set(CH, 'own'); alive(); verdict('ok');
  post(Q, 1); post(Q, 1, 'marko');
  await walk(0, 1);
  card().up();
  cards()[0].remindAt = NOON + 600 * MIN;
  await walk(2, 2);
  expect(h.minutes.map(m => m.n)).toEqual(['1', '2']);
});
test('the user\'s mark is an emoji alone: Soroka writes its own words, Teams would keep an emoji as a picture and Soroka take it for the user\'s message', async () => {
  only(CH); set(CH, 'mark'); alive();
  h.settings.takenText = '👀';
  post(Q);
  await walk(0, 2);
  expect([h.marks.map(m => m.text), looked()]).toEqual([[TAKEN], 1]);
});
