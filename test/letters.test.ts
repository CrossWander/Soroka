// New letters of the work mail (src/letters.ts): asked for once a minute, one short card for what is new, held while nobody
// would see it. The mail's answers are made up here as src/ews.ts reads them; the requests themselves: test/ews.test.ts.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type L = { id: string; from?: string; subject?: string; text?: string; at: number; came?: number; link?: string; toMe?: boolean }; // came: its time to the millisecond, `at` as the server says it
const h = vi.hoisted(() => ({ box: [] as any[], asked: [] as number[], away: false, status: 200, site: null as { url: string; savedAt: number } | null, kept: null as any, logs: [] as string[], toasts: [] as any[], list: [] as any[],
  dings: [] as boolean[], opened: [] as string[], quiet: false, busy: false, idle: 'active', settings: { mailLetters: true } }));
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleState: (s: number) => (s === 300 ? h.idle : 'active') }, shell: { openExternal: async (u: string) => { h.opened.push(u); } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, settings: h.settings,
  readJson: (_n: string, d: object) => ({ ...d, ...h.kept }), writeJson: (_n: string, v: object) => { h.kept = JSON.parse(JSON.stringify(v)); } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { n: number }) => (p ? `${k} ${p.n}` : k) }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); }, ding: (important: boolean) => { h.dings.push(important); } }));
vi.mock('../src/filters', () => ({ quiet: () => h.quiet, screenBusy: () => h.busy }));
vi.mock('../src/notices', () => ({ keep: (n: unknown) => { h.list.push(n); } })); // the bell's list
// the server's side of the request: unread, received after that time, the newest first
vi.mock('../src/ews', () => ({ lettersRequest: (after: Date) => String(after.getTime()), parseLetters: (x: string) => JSON.parse(x) }));
vi.mock('../src/mail', () => ({ mailSite: () => h.site, ask: async (body: string) => {
  h.asked.push(Number(body));
  return h.away ? null : { status: h.status, text: JSON.stringify(h.box.filter(l => (l.came ?? l.at) > Number(body)).sort((a, b) => b.at - a.at)) };
} }));

const MIN = 60_000, START = new Date(2026, 11, 23, 10, 0).getTime(), SITE = 'https://mail.example.test/owa/';
const comes = (l: L) => h.box.push({ from: 'Олена Приклад', subject: 'Договір на підпис', text: 'Доброго дня!', link: `${SITE}?ItemID=${l.id}&exvsurl=1`, toMe: true, ...l });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function start() { vi.clearAllTimers(); vi.resetModules(); (await import('../src/letters')).startLetters(); await wait(0); }
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  Object.assign(h, { box: [], asked: [], away: false, status: 200, site: { url: SITE, savedAt: START - 86_400_000 }, kept: null, logs: [], toasts: [], list: [], dings: [], opened: [], quiet: false, busy: false, idle: 'active' });
  h.settings.mailLetters = true;
});
afterEach(() => { vi.useRealTimers(); });

test('one new letter: a short card once, with who, what and the first words; nothing older than the first start', async () => {
  comes({ id: 'old', at: START - 1_000 });
  await start();
  expect([h.toasts, h.asked]).toEqual([[], [START]]);
  comes({ id: 'A', at: START + 20_000, text: `${'слово '.repeat(40)}` });
  await wait(MIN);
  expect(h.toasts.length).toBe(1);
  const { click, actions, ...card } = h.toasts[0];
  expect(card).toEqual({ title: '✉ Олена Приклад', message: `Договір на підпис\n${'слово '.repeat(16).trim()}…`, full: true, tone: 'accent' });
  expect(h.dings).toEqual([false]);
  click();
  expect([actions.map((a: { label: string }) => a.label), h.opened]).toEqual([['mail.box'], [`${SITE}?ItemID=A&exvsurl=1`]]);
  actions[0].run(); // the letter's own page has no way to the mailbox
  expect(h.opened.at(-1)).toBe(SITE);
  await wait(5 * MIN);
  expect([h.toasts.length, h.asked.length]).toEqual([1, 7]);
  await start(); // started again: not told twice
  expect(h.toasts.length).toBe(1);
});
test('no sender, no subject, no text: never a blank card', async () => {
  await start();
  comes({ id: 'A', at: START + 1_000, from: '', subject: '', text: 'Без теми' });
  await wait(MIN);
  comes({ id: 'B', at: START + 61_000, text: '' });
  await wait(MIN);
  comes({ id: 'C', at: START + 121_000, from: '', subject: '', text: '' });
  comes({ id: 'D', at: START + 122_000 });
  await wait(MIN);
  expect(h.toasts.map(o => [o.title, o.message])).toEqual([['✉ mail.letter', 'Без теми'], ['✉ Олена Приклад', 'Договір на підпис'],
    ['✉ mail.letters 2', 'Олена Приклад · Договір на підпис\nmail.letter']]);
});
test('several at once: one card, three of them named, the mail itself behind it; 60 after a weekend the same, once', async () => {
  await start();
  for (let i = 1; i <= 5; i++) comes({ id: `L${i}`, at: START + i * 1_000, from: `Автор ${i}`, subject: `Тема ${i}` });
  await wait(MIN);
  expect(h.toasts.map(({ click: _, ...o }) => o)).toEqual([{ title: '✉ mail.letters 5', message: 'Автор 5 · Тема 5\nАвтор 4 · Тема 4\nАвтор 3 · Тема 3\nmail.lettersMore 2', full: true, tone: 'accent' }]);
  h.toasts[0].click();
  expect(h.opened).toEqual([SITE]);
  h.away = true; // no VPN
  for (let i = 1; i <= 60; i++) comes({ id: `W${i}`, at: START + 70_000 + i * 1_000 });
  await wait(10 * MIN);
  expect(h.toasts.length).toBe(1);
  h.away = false;
  await wait(3 * MIN);
  expect(h.toasts.slice(1).map(o => o.title)).toEqual(['✉ mail.letters 60']);
});
test('a letter not to the user themselves: no card, and looked at once', async () => {
  await start();
  comes({ id: 'cc', at: START + 5_000, toMe: false });
  await wait(2 * MIN);
  expect([h.toasts, h.asked]).toEqual([[], [START, START, START]]);
  expect(h.logs).toEqual(['mail: 1 new letters, 0 to the user, 1 with a link']);
});
test('quiet hours, a full screen: no card, the list has each at once; the user away: nothing asked; then all still unread in one card', async () => {
  await start();
  for (const [i, how] of [{ quiet: true }, { quiet: false, busy: true }].entries()) {
    Object.assign(h, how);
    comes({ id: `Q${i}`, at: START + 10_000 + i });
    await wait(2 * MIN);
    expect([h.toasts, h.list.length]).toEqual([[], i + 1]);
  }
  expect(h.logs).toEqual(Array(2).fill('mail: 1 new letters in the list, the card held'));
  const n = h.asked.length;
  Object.assign(h, { busy: false, idle: 'locked' });
  comes({ id: 'Q2', at: START + 10_002 });
  await wait(2 * MIN);
  expect([h.toasts, h.list.length, h.asked.length]).toEqual([[], 2, n]);
  h.idle = 'active';
  h.box.shift(); // read on the phone meanwhile
  await wait(MIN);
  expect([h.toasts.map(o => o.title), h.list.map(x => x.key)]).toEqual([['✉ mail.letters 2'], ['letter:Q0', 'letter:Q1', 'letter:Q2']]);
  await start(); // started again: none told of, none listed twice
  await wait(2 * MIN);
  expect([h.toasts.length, h.list.length]).toEqual([1, 3]);
});
test('the list: each letter a line of its own, by its own time, with its own link; never its first words', async () => {
  await start();
  comes({ id: 'A', at: START + 1_000 });
  comes({ id: 'B', at: START + 2_000, from: '', subject: '', link: '' });
  comes({ id: 'cc', at: START + 3_000, toMe: false });
  await wait(MIN);
  expect(h.toasts.length).toBe(1);
  expect(h.list.sort((a, b) => a.at - b.at)).toEqual([
    { key: 'letter:A', kind: 'letter', title: 'Олена Приклад', text: 'Договір на підпис', at: START + 1_000, open: { letter: `${SITE}?ItemID=A&exvsurl=1` } },
    { key: 'letter:B', kind: 'letter', title: 'mail.letter', text: '', at: START + 2_000, open: { letter: SITE } }]);
});
// The letter's page is taken from the link, the host always from the settings: a server may name itself by its inner name
test('the click: the letter on the mail\'s own address, whatever host the link names; no link: the mail', async () => {
  h.site!.url = 'https://mail.example.test/owa'; // as typed, without the last slash
  await start();
  const links = ['https://srv01.inner.test/owa/?ItemID=X%2B1', '?ae=Item&a=Open&id=2', 'javascript:alert(1)', 'https://evil.test/login', '', 'foo:.evil.test/?id=1'];
  for (const [i, link] of links.entries()) { comes({ id: `K${i}`, at: START + 1_000 + i * MIN, link }); await wait(MIN); }
  h.toasts.forEach(o => o.click());
  expect(h.toasts.map(o => !!o.actions)).toEqual([true, true, false, false, false, false]); // the click opens the mailbox itself: no button for it
  expect(h.opened).toEqual(['https://mail.example.test/owa/?ItemID=X%2B1', 'https://mail.example.test/owa/?ae=Item&a=Open&id=2',
    'https://mail.example.test/owa', 'https://mail.example.test/owa', 'https://mail.example.test/owa', 'https://mail.example.test/owa']);
});
// Held up on its way, or moved in from the junk: it was never told of
test('a letter that reaches the Inbox after a later one: told of too, once; not when it is over an hour behind', async () => {
  await start();
  comes({ id: 'A', at: START + 50_000 });
  await wait(MIN);
  comes({ id: 'late', at: START + 20_000, subject: 'Запізнілий' });
  comes({ id: 'same', at: START + 50_000, subject: 'Тієї ж секунди' });
  await wait(MIN);
  expect(h.toasts.map(o => o.title)).toEqual(['✉ Олена Приклад', '✉ mail.letters 2']);
  expect(h.list.map(x => x.key)).toEqual(['letter:A', 'letter:same', 'letter:late']);
  const all = h.box;
  h.box = []; // read, then marked unread again
  await wait(MIN);
  h.box = all;
  await wait(MIN);
  await start(); // nor after a restart
  expect([h.toasts.length, h.list.length]).toEqual([2, 3]);
  comes({ id: 'B', at: START + 120 * MIN });
  await wait(MIN);
  comes({ id: 'old', at: START + 59 * MIN });
  comes({ id: 'late2', at: START + 61 * MIN });
  await wait(2 * MIN);
  expect(h.list.slice(3).map(x => x.key)).toEqual(['letter:B', 'letter:late2']);
  const last = { B: START + 120 * MIN, late2: START + 61 * MIN };
  expect([h.toasts.length, h.kept]).toEqual([4, { after: START + 60 * MIN, told: last, lines: last }]);
});
// The server's times are whole seconds, its letters come between them: the hour's edge falls inside a letter's own second
test('a letter in the very second of the hour\'s edge is not told of again', async () => {
  await start();
  comes({ id: 'A', at: START + MIN, came: START + MIN + 400 });
  await wait(2 * MIN);
  comes({ id: 'B', at: START + 61 * MIN });
  await wait(3 * MIN);
  expect([h.asked.at(-1), h.list.map(x => x.key), h.toasts.length]).toEqual([START + MIN, ['letter:A', 'letter:B'], 2]);
});
test('another login saved: nothing older than that; no login: nothing asked', async () => {
  await start();
  comes({ id: 'theirs', at: START + 90_000 });
  h.site = null;
  await wait(2 * MIN);
  const n = h.asked.length;
  h.site = { url: SITE, savedAt: START + 100_000 };
  await wait(MIN);
  expect([n, h.asked.at(-1), h.toasts]).toEqual([1, START + 100_000, []]);
});
test('switched off: nothing asked; on again: only what comes from then on', async () => {
  await start();
  h.settings.mailLetters = false;
  await wait(MIN);
  comes({ id: 'A', at: START + 70_000 });
  await wait(3 * MIN);
  expect([h.asked.length, h.list]).toEqual([1, []]);
  h.settings.mailLetters = true;
  await wait(MIN);
  comes({ id: 'B', at: Date.now() + 1_000, subject: 'Нове' });
  await wait(MIN);
  expect(h.toasts.map(o => o.message)).toEqual(['Нове\nДоброго дня!']);
});
test('letters that cannot be read: said in the log once, and once when they are read again', async () => {
  await start();
  h.away = true;
  await wait(5 * MIN);
  h.away = false;
  await wait(3 * MIN);
  h.status = 500;
  await wait(2 * MIN);
  expect(h.logs).toEqual(['mail: letters not read', 'mail: letters read again', 'mail: letters not read (500)']);
});
test('kept on disk: ids and times alone; in the log: counts', async () => {
  await start();
  comes({ id: 'A', at: START + 1_000 }); comes({ id: 'B', at: START + 2_000, toMe: false, link: '' });
  await wait(MIN);
  expect(h.kept).toEqual({ after: START, told: { A: START + 1_000, B: START + 2_000 }, lines: { A: START + 1_000 } });
  expect(h.logs).toEqual(['mail: 2 new letters, 1 to the user, 1 with a link']);
});
