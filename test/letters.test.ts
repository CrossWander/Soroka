// The work mail's letters (src/letters.ts): the list has them as the mailbox does, read or not; a new one gets one short card, held
// while nobody would see it. The mail's answers are made up here as src/ews.ts reads them; the requests themselves: test/ews.test.ts.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type L = { id: string; from?: string; subject?: string; text?: string; at: number; link?: string; toMe?: boolean; unread?: boolean };
const h = vi.hoisted(() => ({ box: [] as any[], asked: [] as string[], away: false, status: 200, counts: true, site: null as { url: string; savedAt: number } | null, kept: null as any, logs: [] as string[], toasts: [] as any[], list: [] as any[],
  puts: 0, dings: [] as boolean[], opened: [] as string[], quiet: false, busy: false, idle: 'active', settings: { mailLetters: true } }));
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleState: (s: number) => (s === 300 ? h.idle : 'active') }, shell: { openExternal: async (u: string) => { h.opened.push(u); } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, settings: h.settings,
  readJson: (_n: string, d: object) => ({ ...d, ...h.kept }), writeJson: (_n: string, v: object) => { h.kept = JSON.parse(JSON.stringify(v)); } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { n: number }) => (p ? `${k} ${p.n}` : k) }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); }, ding: (important: boolean) => { h.dings.push(important); } }));
vi.mock('../src/filters', () => ({ quiet: () => h.quiet, screenBusy: () => h.busy }));
vi.mock('../src/notices', () => ({ putLetters: (l: unknown[]) => { h.puts++; h.list = l; } })); // the list behind ✉
// the server's side: the Inbox's two counts; the letters received after a time, the newest first
vi.mock('../src/ews', () => ({ inboxRequest: 'counts', parseInbox: (x: string) => x, lettersRequest: (after: Date) => String(after.getTime()), parseLetters: (x: string) => JSON.parse(x) }));
vi.mock('../src/mail', () => ({ mailSite: () => h.site, ask: async (body: string) => {
  h.asked.push(body === 'counts' ? body : 'letters');
  if (h.away) return null;
  if (body === 'counts') return h.counts ? { status: 200, text: `${h.box.filter(l => l.unread).length}/${h.box.length}` } : { status: 500, text: '' };
  return { status: h.status, text: JSON.stringify(h.box.filter(l => l.at > Number(body)).sort((a, b) => b.at - a.at)) };
} }));

const MIN = 60_000, START = new Date(2026, 11, 23, 10, 0).getTime(), DAY = 86_400_000, SITE = 'https://mail.example.test/owa/';
const comes = (l: L) => { const full = { from: 'Олена Приклад', subject: 'Договір на підпис', text: 'Доброго дня!', link: `${SITE}?ItemID=${l.id}&exvsurl=1`, toMe: true, unread: true, ...l }; h.box.push(full); return full; };
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const reads = () => h.asked.filter(a => a === 'letters').length;
const list = () => h.list.map(l => [l.key.replace('letter:', ''), l.unread]);
async function start() { vi.clearAllTimers(); vi.resetModules(); const m = await import('../src/letters'); m.startLetters(); await wait(0); return m; }
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  Object.assign(h, { box: [], asked: [], away: false, status: 200, counts: true, site: { url: SITE, savedAt: START - DAY }, kept: null, logs: [], toasts: [], list: [], puts: 0, dings: [], opened: [], quiet: false, busy: false, idle: 'active' });
  h.settings.mailLetters = true;
});
afterEach(() => { vi.useRealTimers(); });

// ---------- the list ----------
test('the list: the week\'s letters to the user as the mailbox has them, read or not, with the first words and the link', async () => {
  comes({ id: 'old', at: START - 8 * DAY });
  comes({ id: 'read', at: START - 2 * DAY, unread: false });
  comes({ id: 'cc', at: START - DAY, toMe: false });
  comes({ id: 'A', at: START - 1_000 });
  comes({ id: 'B', at: START - 2_000, from: '', subject: '', text: '', link: '' });
  await start();
  expect(h.list).toEqual([
    { key: 'letter:A', title: 'Олена Приклад', text: 'Договір на підпис', words: 'Доброго дня!', at: START - 1_000, unread: true, open: { letter: `${SITE}?ItemID=A&exvsurl=1` } },
    { key: 'letter:B', title: 'mail.letter', text: '', words: '', at: START - 2_000, unread: true, open: { letter: SITE } },
    { key: 'letter:read', title: 'Олена Приклад', text: 'Договір на підпис', words: 'Доброго дня!', at: START - 2 * DAY, unread: false, open: { letter: `${SITE}?ItemID=read&exvsurl=1` } }]);
  expect([h.toasts, h.logs]).toEqual([[], ['mail: 3 letters of 7 days, 2 unread']]); // none of them came while Soroka watched
});
test('read on the phone, deleted: so in the list within a minute; nothing changed: the two counts alone are asked for', async () => {
  const a = comes({ id: 'A', at: START - 2_000 });
  comes({ id: 'B', at: START - 1_000 });
  await start();
  await wait(5 * MIN);
  expect([h.asked.length, reads(), h.puts]).toEqual([7, 1, 1]);
  a.unread = false;
  await wait(MIN);
  expect(list()).toEqual([['B', true], ['A', false]]);
  h.box.pop();
  await wait(MIN);
  expect([list(), reads()]).toEqual([[['A', false]], 3]);
});
test('one read and another marked unread leave the counts as they were: the letters are read every 10 minutes all the same', async () => {
  const a = comes({ id: 'A', at: START - 2_000 }), b = comes({ id: 'B', at: START - 1_000, unread: false });
  await start();
  [a.unread, b.unread] = [false, true];
  await wait(9 * MIN);
  expect(list()).toEqual([['B', false], ['A', true]]);
  await wait(MIN);
  expect(list()).toEqual([['B', true], ['A', false]]);
});
test('the counts not given: the letters are read each time; no answer at all: not asked for more, the list stays', async () => {
  comes({ id: 'A', at: START - 1_000 });
  h.counts = false;
  await start();
  await wait(2 * MIN);
  expect([reads(), h.logs]).toEqual([3, ['mail: the counts not given (500)', 'mail: 1 letters of 7 days, 1 unread']]);
  h.away = true;
  h.box = [];
  await wait(2 * MIN);
  expect([reads(), list()]).toEqual([3, [['A', true]]]);
});
test('opened from the list or a card: looked at again 10 s later, as the mail\'s page marks it read; the list opened: at once', async () => {
  const a = comes({ id: 'A', at: START - 1_000 }), m = await start();
  m.letterOpened();
  a.unread = false;
  await wait(9_000);
  expect(list()).toEqual([['A', true]]);
  await wait(1_000);
  expect(list()).toEqual([['A', false]]);
  a.unread = true;
  m.lookNow();
  await wait(0);
  expect(list()).toEqual([['A', true]]);
});
test('another mailbox: its letters at once, whatever its counts; a login changed between the two requests: nothing put', async () => {
  comes({ id: 'A', at: START - 1_000 });
  await start();
  h.box = []; comes({ id: 'Z', at: START - 5_000 }); // as many as in the other one
  h.site = { url: SITE, savedAt: START + 1 };
  await wait(MIN);
  expect(list()).toEqual([['Z', true]]);
  h.box = []; comes({ id: 'Y', at: START - 5_000, unread: false });
  let looks = 0; const site = h.site;
  Object.defineProperty(h, 'site', { configurable: true, get: () => (looks++ ? { ...site!, savedAt: START + 2 } : site) });
  await wait(MIN);
  Object.defineProperty(h, 'site', { configurable: true, writable: true, value: site });
  expect([looks > 1, list()]).toEqual([true, [['Z', true]]]);
});
test('no login: nothing asked; the user away: nothing asked till they are back', async () => {
  h.site = null;
  await start();
  await wait(2 * MIN);
  h.site = { url: SITE, savedAt: START };
  h.idle = 'locked';
  await wait(2 * MIN);
  expect(h.asked).toEqual([]);
  h.idle = 'active';
  await wait(MIN);
  expect(h.asked).toEqual(['counts', 'letters']);
});

// ---------- the card ----------
test('one new letter: a short card once, with who, what and the first words; nothing older than the first start', async () => {
  comes({ id: 'old', at: START - 1_000 });
  await start();
  expect(h.toasts).toEqual([]);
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
test('a letter not to the user themselves, or read elsewhere before Soroka saw it: no card, nor once it is marked unread', async () => {
  await start();
  comes({ id: 'cc', at: START + 5_000, toMe: false });
  const read = comes({ id: 'read', at: START + 6_000, unread: false });
  await wait(2 * MIN);
  read.unread = true; // to come back to it later
  await wait(2 * MIN);
  await start();
  expect([h.toasts, list()]).toEqual([[], [['read', true]]]);
});
test('quiet hours, a full screen: no card, the list has each at once; then all still unread in one card', async () => {
  await start();
  for (const [i, how] of [{ quiet: true }, { quiet: false, busy: true }].entries()) {
    Object.assign(h, how);
    comes({ id: `Q${i}`, at: START + 10_000 + i });
    await wait(2 * MIN);
    expect([h.toasts, h.list.length]).toEqual([[], i + 1]);
  }
  expect(h.logs.filter(l => l.includes('held'))).toEqual(['mail: 1 new letters, the card held', 'mail: 2 new letters, the card held']);
  comes({ id: 'Q2', at: START + 10_002 });
  h.box[0].unread = false; // read on the phone meanwhile
  h.busy = false;
  await wait(MIN);
  expect(h.toasts.map(o => o.title)).toEqual(['✉ mail.letters 2']);
  await start(); // started again: none told of
  await wait(2 * MIN);
  expect(h.toasts.length).toBe(1);
});
// Held up on its way, or moved in from the junk: it was never told of
test('a letter that reaches the Inbox after a later one: told of too, once', async () => {
  await start();
  comes({ id: 'A', at: START + 130 * MIN });
  await wait(MIN);
  comes({ id: 'late', at: START + 20_000, subject: 'Запізнілий' });
  comes({ id: 'same', at: START + 130 * MIN, subject: 'Тієї ж секунди' });
  await wait(MIN);
  expect(h.toasts.map(o => o.title)).toEqual(['✉ Олена Приклад', '✉ mail.letters 2']);
  const all = h.box;
  h.box = []; // away from the Inbox and back
  await wait(MIN);
  h.box = all;
  await wait(MIN);
  await start(); // nor after a restart
  expect([h.toasts.length, h.list.length]).toEqual([2, 3]);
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
test('another login saved: no card for anything older than that', async () => {
  await start();
  comes({ id: 'theirs', at: START + 30_000 });
  h.site = { url: SITE, savedAt: START + 40_000 };
  await wait(MIN);
  comes({ id: 'B', at: START + 70_000, subject: 'Нове' });
  await wait(MIN);
  expect(h.toasts.map(o => o.message)).toEqual(['Нове\nДоброго дня!']);
});
test('the cards switched off: the list goes on; on again: a card only for what comes from then on', async () => {
  await start();
  h.settings.mailLetters = false;
  comes({ id: 'A', at: START + 30_000 });
  await wait(3 * MIN);
  expect([h.toasts, list()]).toEqual([[], [['A', true]]]);
  h.settings.mailLetters = true;
  await wait(MIN);
  comes({ id: 'B', at: Date.now() + 1_000, subject: 'Нове' });
  await wait(MIN);
  expect(h.toasts.map(o => o.message)).toEqual(['Нове\nДоброго дня!']);
});

// ---------- the log and the disk ----------
test('letters that cannot be read: said in the log once, and once when they are read again', async () => {
  await start();
  h.logs = [];
  h.away = true;
  await wait(5 * MIN);
  h.away = false;
  await wait(3 * MIN);
  h.status = 500;
  comes({ id: 'A', at: START + 9 * MIN });
  await wait(2 * MIN);
  expect(h.logs).toEqual(['mail: letters not read', 'mail: letters read again', 'mail: letters not read (500)']);
  h.status = 200;
  await wait(MIN);
  expect(list()).toEqual([['A', true]]); // the counts were as in the look that failed
});
test('kept on disk: ids and times alone, a week of them; in the log: counts', async () => {
  await start();
  comes({ id: 'A', at: START + 1_000 });
  await wait(MIN);
  expect(h.kept).toEqual({ after: START, told: { A: START + 1_000 } });
  expect(h.logs).toEqual(['mail: 0 letters of 7 days, 0 unread', 'mail: 1 letters of 7 days, 1 unread', 'mail: 1 new letters, 1 with a link']);
  vi.setSystemTime(START + 8 * DAY);
  comes({ id: 'B', at: START + 8 * DAY });
  await wait(MIN);
  expect(h.kept.told).toEqual({ B: START + 8 * DAY });
});
test('the times the build before kept (told of up to an hour back): nothing told of twice', async () => {
  h.kept = { after: START - 3_600_000, told: { A: START - 60_000 }, lines: { A: START - 60_000 } };
  comes({ id: 'A', at: START - 60_000 });
  comes({ id: 'B', at: START - 2 * 3_600_000 });
  await start();
  expect(h.toasts).toEqual([]);
});
