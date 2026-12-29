// The work mail's letters (src/letters.ts): the list has them as the mailbox does, read or not; a new one gets one short card, held
// while nobody would see it. The mail's answers are made up here as a mailbox gives them (src/mailbox.ts); Exchange's own: test/exchange.test.ts.
// Most tests have one mailbox, `site`; those at the end a second one, `more`.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type L = { id: string; from?: string; subject?: string; text?: string; at: number; link?: string; toMe?: boolean; unread?: boolean };
const h = vi.hoisted(() => ({ box: [] as any[], asked: [] as string[], away: false, status: 200, counts: true, deaf: false, marks: [] as string[][], site: null as { url: string; savedAt: number } | null, more: null as { url: string; savedAt: number; box: any[]; away?: boolean; opened?: string[] } | null, kept: null as any, logs: [] as string[], toasts: [] as any[], lists: {} as Record<number, any[]>, get list() { return Object.values(this.lists).flat(); },
  changed: (() => {}) as (gone: boolean) => void, puts: 0, dings: [] as boolean[], opened: [] as string[], quiet: false, busy: false, idle: 'active', settings: { mailLetters: true } }));
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleState: (s: number) => (s === 300 ? h.idle : 'active') }, shell: { openExternal: async (u: string) => { h.opened.push(u); } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, settings: h.settings,
  readJson: (_n: string, d: object) => ({ ...d, ...h.kept }), writeJson: (_n: string, v: object) => { h.kept = JSON.parse(JSON.stringify(v)); } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { n: number }) => (p ? `${k} ${p.n}` : k) }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); }, ding: (important: boolean) => { h.dings.push(important); } }));
vi.mock('../src/filters', () => ({ quiet: () => h.quiet, screenBusy: () => h.busy }));
vi.mock('../src/notices', () => ({ putLetters: (of: number, l: unknown[]) => { h.puts++; h.lists[h.site?.savedAt === of ? 0 : of] = l; } })); // the list behind ✉; 0: whatever mailbox `site` is
// the mailbox: the Inbox's two counts; the letters received after a time, the newest first
const account = vi.hoisted(() => (site: { url: string; savedAt: number }, box: object, tag = '', name = '') => ({ id: site.savedAt, kind: tag === ' (gmail)' ? 'gmail' : 'exchange', page: site.url, name: () => name, say: (line: string) => { h.logs.push(`mail${tag}: ${line}`); }, calendar: null, letters: { ask: (question: (b: object) => unknown) => question(box) } }));
const work = vi.hoisted(() => ({
  counts: async () => { h.asked.push('counts'); return h.away ? null : h.counts ? { value: `${h.box.filter(l => l.unread).length}/${h.box.length}`, why: '200' } : { value: null, why: '500' }; },
  letters: async (after: Date) => {
    h.asked.push('letters');
    if (h.away) return null;
    return { value: h.status === 200 ? JSON.parse(JSON.stringify(h.box.filter(l => l.at > after.getTime()).sort((a, b) => b.at - a.at))) : null, why: String(h.status) };
  },
  markRead: async (ids: string[]) => {
    h.marks.push(ids);
    if (h.away) return new Promise(r => { setTimeout(r, 15_000, null); });
    if (h.deaf) return { value: null, why: '500 ErrorServerBusy' };
    await new Promise(r => { setTimeout(r, 2_000); });
    for (const l of h.box) if (ids.includes(l.id)) l.unread = false;
    return { value: true, why: '200' };
  } }));
vi.mock('../src/accounts', () => {
  let was = { key: '', more: null as object | null, all: [] as { id: number }[] }; // the same objects till a login is saved
  const accounts = () => {
    const key = JSON.stringify(h.site), several = !!h.more, more = h.more!;
    if (key !== was.key || more !== was.more) was = { key, more, all: [...(h.site ? [account(h.site, work, several ? ' (exchange)' : '', several ? 'Робоча' : '')] : []), ...(several ? [account(more, {
      counts: async () => (more.away ? null : { value: `${more.box.length}`, why: '200' }), letters: async () => (more.away ? null : { value: more.box, why: '200' }),
      markRead: async (ids: string[]) => { (more.opened ??= []).push(...ids); return more.away ? null : { value: true, why: 'OK' }; } }, ' (gmail)', 'Gmail')] : [])] };
    return was.all;
  };
  return { accounts, alive: (a: object) => accounts().includes(a as never), onChange: (fn: (gone: boolean) => void) => { h.changed = fn; } };
});

const MIN = 60_000, START = new Date(2026, 11, 23, 10, 0).getTime(), DAY = 86_400_000, SITE = 'https://mail.example.test/owa/';
const comes = (l: L) => { const full = { from: 'Олена Приклад', subject: 'Договір на підпис', text: 'Доброго дня!', link: `${SITE}?ItemID=${l.id}&exvsurl=1`, toMe: true, unread: true, ...l }; h.box.push(full); return full; };
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const reads = () => h.asked.filter(a => a === 'letters').length;
const list = () => h.list.map(l => [l.key.replace('letter:', ''), l.unread]);
async function start() { vi.clearAllTimers(); vi.resetModules(); const m = await import('../src/letters'); m.startLetters(); await wait(0); return m; }
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  Object.assign(h, { box: [], asked: [], away: false, status: 200, counts: true, deaf: false, marks: [], site: { url: SITE, savedAt: START - DAY }, more: null, kept: null, logs: [], toasts: [], lists: {}, puts: 0, dings: [], opened: [], quiet: false, busy: false, idle: 'active' });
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
  m.letterOpened('letter:none');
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
// 2026-12-24: a letter opened from the list stayed bold there: Gmail had not marked it, and the work mail's took 10 s and more
test('opened from the list or its card: read in the list at once, before the mail says so; the mail\'s own word stands after', async () => {
  comes({ id: 'A', at: START - 2_000 });
  comes({ id: 'B', at: START - 1_000, link: '' }); // no page of its own: the click opens the mailbox, the letter is not read by that
  const m = await start();
  m.letterOpened('letter:A'); m.letterOpened('letter:B');
  expect(list()).toEqual([['B', true], ['A', false]]);
  await wait(MIN);
  expect([list(), reads()]).toEqual([[['B', true], ['A', false]], 1]); // the counts as they were: no other read
  comes({ id: 'C', at: START + 30_000 });
  await wait(MIN);
  expect(list()).toEqual([['C', true], ['B', true], ['A', true]]);
  h.toasts[0].click();
  expect(list()).toEqual([['C', false], ['B', true], ['A', true]]);
});
test('another mailbox: its letters at once, whatever its counts; a login changed between the two requests: nothing put', async () => {
  comes({ id: 'A', at: START - 1_000 });
  await start();
  h.box = []; comes({ id: 'Z', at: START - 5_000 }); // as many as in the other one
  h.site = { url: SITE, savedAt: START + 1 };
  await wait(MIN);
  expect(list()).toEqual([['Z', true]]);
  h.box = []; comes({ id: 'Y', at: START - 5_000, unread: false });
  const read = work.letters, puts = h.puts;
  work.letters = async after => { h.site = { url: SITE, savedAt: START + 2 }; return read(after); };
  await wait(MIN);
  work.letters = read;
  expect([h.puts, list()]).toEqual([puts, [['Z', true]]]);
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
test('the click: the letter\'s own page; none: the mail', async () => {
  h.site!.url = 'https://mail.example.test/owa'; // as typed, without the last slash
  await start();
  const links = ['https://mail.example.test/owa/?ItemID=X%2B1', ''];
  for (const [i, link] of links.entries()) { comes({ id: `K${i}`, at: START + 1_000 + i * MIN, link }); await wait(MIN); }
  h.toasts.forEach(o => o.click());
  expect(h.toasts.map(o => !!o.actions)).toEqual([true, false]); // the click opens the mailbox itself: no button for it
  expect(h.opened).toEqual(['https://mail.example.test/owa/?ItemID=X%2B1', 'https://mail.example.test/owa']);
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

// ---------- several mailboxes ----------
const letter = (id: string, at: number, o: object = {}) => ({ id, from: 'Банк Приклад', subject: 'Виписка', text: 'Ваша виписка', at, link: `https://home.example.test/${id}`, toMe: true, unread: true, ...o });
test('two mailboxes: the letters of each put as its own, the card says whose they are, the log which one', async () => {
  comes({ id: 'W', at: START - 1_000 });
  h.more = { url: 'https://home.example.test/', savedAt: START - DAY + 1, box: [letter('H', START - 2_000)] };
  await start();
  expect(Object.entries(h.lists).map(([of, l]) => [of, l.map(x => x.key)])).toEqual([['0', ['letter:W']], [`${START - DAY + 1}`, ['letter:H']]]);
  expect(h.logs).toEqual(['mail (exchange): 1 letters of 7 days, 1 unread', 'mail (gmail): 1 letters of 7 days, 1 unread']);
  h.more.box = [letter('H2', START + 1_000), ...h.more.box];
  comes({ id: 'W2', at: START + 2_000 });
  await wait(MIN);
  expect(h.toasts.map(o => o.title)).toEqual(['✉ Олена Приклад · Робоча', '✉ Банк Приклад · Gmail']);
  h.toasts[1].actions[0].run();
  expect(h.opened).toEqual(['https://home.example.test/']);
});
test('opened from here: Gmail is told, once and of that letter alone; the work mail\'s page marks its own', async () => {
  comes({ id: 'A', at: START - 2_000 });
  h.more = { url: 'https://mail.example.org/', savedAt: START - DAY + 1, box: [{ id: 'G', from: 'Марко', subject: 'Звіт', text: '', at: START - 1_000, link: 'https://mail.example.org/#G', toMe: true, unread: true }] };
  const m = await start();
  m.letterOpened('letter:A'); m.letterOpened('letter:G'); m.letterOpened('letter:G');
  await wait(0);
  expect([h.more.opened, h.logs.filter(l => /opened/.test(l))]).toEqual([['G'], ['mail (gmail): the letter opened: marked read']]);
  h.more.box[0].unread = h.more.away = true;
  m.letterOpened('letter:G');
  await wait(0);
  expect(h.logs.at(-1)).toBe('mail (gmail): the letter opened: not marked read (no answer)');
});
// ---------- marked read by the user's word (the user, 2026-12-29: «кнопку чтобы сделать письма прочтенные») ----------
const line = (id: string, of = h.site!.savedAt) => ({ of, key: `letter:${id}` });
test('marked read: in the list at once, in the mailbox after; those alone; a look meanwhile does not bring them back', async () => {
  for (const [i, id] of ['A', 'B', 'C'].entries()) comes({ id, at: START - 1_000 * (i + 1) });
  const m = await start();
  m.markRead([line('A'), line('C')]);
  expect(list()).toEqual([['A', false], ['B', true], ['C', false]]);
  comes({ id: 'D', at: START }); // the counts change: the letters are read while the mailbox has them unread still
  m.lookNow();
  await wait(1_000);
  expect(list()).toEqual([['D', true], ['A', false], ['B', true], ['C', false]]);
  await wait(1_000);
  expect([h.marks, h.logs.filter(l => /marked/.test(l)), h.toasts.filter(x => x.tone === 'error')]).toEqual([[['A', 'C']], ['mail: 2 letters marked read'], []]);
  h.box[0].unread = true; // marked unread there later: the mailbox's own word again
  comes({ id: 'E', at: START + 5_000 });
  await wait(MIN);
  expect(list()).toEqual([['E', true], ['D', true], ['A', true], ['B', true], ['C', false]]);
});
test('not marked in the mailbox: unread again, and said; no answer at all: the same, with the VPN named', async () => {
  comes({ id: 'A', at: START - 1_000 });
  const m = await start();
  h.deaf = true;
  m.markRead([line('A')]);
  expect(list()).toEqual([['A', false]]);
  await wait(0);
  expect([list(), h.logs.at(-1), h.toasts.at(-1)]).toEqual([[['A', true]], 'mail: 1 letters not marked read (500 ErrorServerBusy)', { title: 'mail.notMarked', message: '', tone: 'error' }]);
  h.away = true;
  m.markRead([line('A')]);
  await wait(14_000);
  expect(list()).toEqual([['A', false]]);
  await wait(1_000);
  expect([list(), h.logs.filter(l => /not marked/.test(l)).at(-1), h.toasts.at(-1)]).toEqual([[['A', true]], 'mail: 1 letters not marked read (no answer)', { title: 'mail.notMarked', message: 'set.mailAway', tone: 'error' }]);
});
test('marked read before the mailbox is read (a restart): the mailbox is told all the same, the list follows', async () => {
  comes({ id: 'A', at: START - 1_000 });
  vi.clearAllTimers(); vi.resetModules();
  const m = await import('../src/letters');
  m.markRead([line('A')]);
  await wait(2_000);
  expect([h.marks, h.box[0].unread]).toEqual([[['A']], false]);
});
test('two mailboxes: each is told of its own letters; none of a mailbox: it is not asked', async () => {
  comes({ id: 'A', at: START - 2_000 });
  h.more = { url: 'https://mail.example.org/', savedAt: START - DAY + 1, box: [{ id: 'G', from: 'Марко', subject: 'Звіт', text: '', at: START - 1_000, link: '', toMe: true, unread: true }] };
  const m = await start();
  m.markRead([line('G', h.more.savedAt)]);
  await wait(0);
  expect([h.more.opened, h.marks]).toEqual([['G'], []]);
  m.markRead([line('A'), line('G', h.more.savedAt)]);
  await wait(0);
  expect([h.more.opened, h.marks]).toEqual([['G', 'G'], [['A']]]);
});
test('no VPN for an hour: the other mailbox\'s letters come with their cards, the work ones stay in the list', async () => {
  comes({ id: 'W', at: START - 1_000 });
  h.more = { url: '', savedAt: START - DAY + 1, box: [] };
  await start();
  const works = work.counts;
  work.counts = () => new Promise(() => {}); // not even «no answer»
  for (let i = 1; i <= 3; i++) { h.more.box = [letter(`H${i}`, Date.now() + 1_000), ...h.more.box]; await wait(20 * MIN); }
  work.counts = works;
  expect([h.toasts.length, h.lists[0]!.length, h.lists[START - DAY + 1]!.length]).toEqual([3, 1, 3]);
});
test('a mailbox added: no card for what came to it before; the letters told of in the other are not told of again', async () => {
  await start();
  comes({ id: 'W', at: START + 1_000 });
  await wait(MIN);
  expect(h.toasts.length).toBe(1);
  h.more = { url: '', savedAt: Date.now(), box: [letter('old', Date.now() - 5_000)] };
  await start();
  await wait(MIN);
  expect(h.toasts.length).toBe(1);
  h.more.box = [letter('new', Date.now() + 1_000), ...h.more.box];
  await wait(MIN);
  expect(h.toasts.length).toBe(2);
});
test('a mailbox without a page: a letter without a link opens nothing, from the list or the card, which has no button', async () => {
  h.site = null;
  h.more = { url: '', savedAt: START - DAY, box: [letter('L', START - 1_000, { link: '' })] };
  await start();
  expect(h.list.map(l => l.open)).toEqual([null]);
  h.more.box = [letter('N', START + 1_000, { link: '' }), ...h.more.box];
  await wait(MIN);
  const [card] = h.toasts;
  card.click?.();
  expect([h.toasts.length, card.actions, h.opened]).toEqual([1, undefined, []]);
});
test('a mailbox gone: nothing of its letters stays on the disk; those of the other before that moment get no card again, a new one does', async () => {
  h.more = { url: '', savedAt: START - DAY, box: [] };
  await start();
  comes({ id: 'W', at: START + 1_000 });
  h.more.box = [letter('G', START + 2_000)];
  await wait(MIN);
  expect([h.toasts.length, Object.keys(h.kept.told).sort()]).toEqual([2, ['G', 'W']]);
  h.changed(false); // a login saved again
  expect(Object.keys(h.kept.told)).toHaveLength(2);
  h.more = null;
  h.changed(true);
  expect(h.kept.told).toEqual({});
  await wait(2 * MIN);
  expect(h.toasts.length).toBe(2);
  comes({ id: 'W2', at: Date.now() + 1_000 });
  await wait(MIN);
  expect(h.toasts.length).toBe(3);
  h.settings.mailLetters = false; // the cards off: they stay so
  await wait(MIN);
  h.changed(true);
  expect(h.kept).toEqual({ after: 0, told: {} });
});
