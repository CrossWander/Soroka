// The mail's calendar by months: the days of the grid and which day a meeting is on (src/shared/calendar.ts), a month read on
// demand and kept in memory (src/calendar.ts). Made-up meetings; Exchange's own answers: test/exchange.test.ts.
process.env.TZ = 'Europe/Kyiv'; // before any Date: the clock changes twice a year whatever the computer's zone
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { monthDays, onDay, type Month } from '../src/shared/calendar';
import type { MailMeeting } from '../src/mailbox';

// ---------- the days ----------
test('the grid: whole weeks from a Monday, each day from its midnight', () => {
  const d = (y: number, m: number) => { const all = monthDays(y, m); return [all.length, new Date(all[0]!).toDateString(), new Date(all.at(-1)!).toDateString()]; };
  expect(d(2026, 11)).toEqual([35, 'Mon Nov 30 2026', 'Sun Jan 03 2027']);
  expect(d(2027, 1)).toEqual([28, 'Mon Feb 01 2027', 'Sun Feb 28 2027']); // four weeks exactly
  expect(d(2027, 4)).toEqual([42, 'Mon Apr 26 2027', 'Sun Jun 06 2027']);
  for (const m of [2, 9]) expect(monthDays(2027, m).every(t => new Date(t).getHours() === 0)).toBe(true); // the clock changes in them
});
test('a meeting is on each of its days and no other', () => {
  const at = (d: number, h = 0) => new Date(2026, 11, d, h).getTime();
  const days = (start: number, end: number) => [22, 23, 24, 25, 26].filter(d => onDay({ start, end }, at(d)));
  expect(days(at(23, 10), at(23, 11))).toEqual([23]);
  expect(days(at(23, 23), at(24, 1))).toEqual([23, 24]);
  expect(days(at(23), at(26))).toEqual([23, 24, 25]); // three whole days: the end is not one of them
  expect(days(at(23), at(23))).toEqual([23]);
  const autumn = (d: number, h = 0) => new Date(2027, 9, d, h).getTime(); // the 31st of October has 25 hours
  expect([30, 31].filter(d => onDay({ start: autumn(31, 23), end: autumn(31, 23) + 30 * 60_000 }, autumn(d)))).toEqual([31]);
});

// ---------- the months ----------
const h = vi.hoisted(() => ({ big: false, asked: [] as string[], answer: (() => null) as () => unknown, week: [] as any[], weekAt: 0, back: 0, tab: 'notices', seen: true, site: null as { url: string; savedAt: number } | null, bad: false, more: null as any, inIt: '',
  logs: [] as string[], events: [] as string[], opened: [] as string[], handlers: {} as Record<string, (...a: any[]) => any> }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/calls', () => ({ inMeeting: (s: string) => s === h.inIt }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => h.seen }));
vi.mock('../src/panel', () => ({ get panelTab() { return h.tab; }, toPanel: (e: string) => { h.events.push(e); } }));
vi.mock('../src/notices', () => ({ openMeeting: (link: string) => { h.opened.push(link); } }));
// the week kept for the reminders: the 23rd to the 30th
vi.mock('../src/mail', () => ({ mailMeetings: () => h.week,
  mailWeek: (id: number) => ({ meetings: id === h.site?.savedAt ? h.week : [], at: id === h.site?.savedAt ? h.weekAt : 0, from: new Date(2026, 11, 23).getTime(), until: new Date(2026, 11, 31).getTime() }) }));
// one mailbox, `site`; in the tests at the end `more` beside it
vi.mock('../src/accounts', () => {
  const made = (id: number, o: object, answer: () => unknown, tag = '', name = '') => ({ id, letters: null, name: () => name, say: (line: string) => { h.logs.push(`mail${tag}: ${line}`); }, calendar: { ask: (question: (box: object) => unknown) => question({ big: () => h.big, meetings: async (from: Date, to: Date) => {
    if (!tag.includes('gmail')) h.asked.push(`${from.toDateString()} – ${to.toDateString()}`);
    const r = await answer() as { status: number; text: string } | null;
    return r && { value: r.status === 200 ? JSON.parse(r.text) : null, why: String(r.status) };
  } }), refused: () => h.bad, get backAt() { return h.back; }, ...o } });
  let was = { key: '', more: null as object | null, all: [] as object[] };
  const accounts = () => {
    const key = JSON.stringify(h.site);
    if (key !== was.key || h.more !== was.more) was = { key, more: h.more, all: [...(h.site ? [made(h.site.savedAt, {}, () => h.answer(), h.more ? ' (exchange)' : '', h.more ? 'Робоча' : '')] : []), ...(h.more ? [{ ...made(h.more.id, { refused: () => !!h.more.bad }, () => h.more.answer(), ' (gmail)', 'Gmail'), ...(h.more.calendar === false ? { calendar: null } : {}) }] : [])] };
    return was.all;
  };
  return { accounts, alive: (a: object) => accounts().includes(a), calendarWord: (a: { calendar: { refused(): boolean } }) => (a.calendar.refused() ? 'mail.refused' : 'mail.notRead'), lost: () => !h.site && h.bad };
});

const MIN = 60_000, START = new Date(2026, 11, 23, 10, 0).getTime(), TEAMS = 'https://teams.microsoft.com/meet/123?p=x';
const at = (d: number, hour = 0, m = 0) => new Date(2026, 11, d, hour, m).getTime();
const meeting = (id: string, o: Partial<MailMeeting> = {}): MailMeeting => ({ id, changeKey: 'K', subject: 'Звіт', start: at(23, 16), end: at(23, 17), place: 'Кімната 5', cancelled: false,
  response: 'Accept', allDay: false, ...o });
const gives = (...list: MailMeeting[]) => { h.answer = () => ({ status: 200, text: JSON.stringify(list) }); };
const slow = (r: unknown) => () => new Promise(done => setTimeout(done, 15_000, r));
const brief = (m: Month) => ({ ...m, read: [...new Set(m.read)] }); // when its days were read: one time for all of them, mostly
const get = (year = 2026, month = 11): Month => h.handlers['calendar:get']!({}, year, month);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const read = async (...a: [number, number] | []) => { get(...a); await wait(0); return get(...a); };
const ids = (m: Month) => m.meetings.map(x => x.id);
beforeEach(async () => {
  vi.useFakeTimers({ now: START });
  Object.assign(h, { big: false, asked: [], answer: () => null, week: [], weekAt: 0, back: 0, tab: 'notices', seen: true, site: { url: 'https://mail.example.test/owa/', savedAt: 1 }, bad: false, more: null, inIt: '', logs: [], events: [], opened: [], handlers: {} });
  vi.resetModules();
  await import('../src/calendar');
});
afterEach(() => { vi.useRealTimers(); });

test('a month: its grid asked for once, given without links; all-day first, then by the time', async () => {
  gives(meeting('B', { place: `Кімната 5; ${TEAMS}` }), meeting('A', { start: at(23, 10), end: at(23, 11), subject: '', place: '' }), meeting('D', { allDay: true, start: at(23), end: at(24) }));
  expect(brief(get())).toEqual({ meetings: [], read: [0], reading: true, failed: '' });
  await wait(0);
  expect([h.asked, h.events]).toEqual([['Mon Nov 30 2026 – Mon Jan 04 2027'], ['calendar']]);
  expect(get().read.length).toBe(35);
  expect(brief(get())).toEqual({ read: [START], reading: false, failed: '', meetings: [
    { id: 'D', title: 'Звіт', place: 'Кімната 5', start: at(23), end: at(24), allDay: true, join: false },
    { id: 'A', title: 'mail.meeting', place: '', start: at(23, 10), end: at(23, 11), allDay: false, join: false },
    { id: 'B', title: 'Звіт', place: 'Кімната 5', start: at(23, 16), end: at(23, 17), allDay: false, join: false }] });
  expect(h.asked.length).toBe(1);
});
test('read again once it is a minute old, not before: a meeting just made is looked for', async () => {
  gives(meeting('A'));
  await read();
  await wait(54_000);
  expect([get().reading, h.asked.length]).toEqual([false, 1]);
  await wait(1_000);
  expect([get().reading, ids(get()), h.asked.length]).toEqual([true, ['A'], 2]);
});
test('a calendar whose whole big file comes each time: every 10 minutes', async () => {
  h.big = true;
  gives(meeting('A'));
  await read();
  await wait(9 * MIN);
  expect([get().reading, h.asked.length]).toEqual([false, 1]);
  await wait(MIN);
  expect([get().reading, h.asked.length]).toEqual([true, 2]);
});
test('flipped through ten months with no answer: the first and the last are asked for, no more', async () => {
  h.answer = slow(null);
  for (let m = 0; m < 10; m++) get(2027, m);
  await wait(60_000);
  expect(h.asked).toEqual(['Mon Dec 28 2026 – Mon Feb 01 2027', 'Mon Sep 27 2027 – Mon Nov 01 2027']);
  expect([get(2027, 9).failed, brief(get(2027, 4))]).toEqual(['mail.notRead', { meetings: [], read: [0], reading: true, failed: '' }]);
});
test('no answer: away, with the days kept for the reminders; tried once a minute, said once in the log', async () => {
  h.week = [meeting('W'), meeting('next', { start: at(29, 10), end: at(29, 11) })];
  expect(brief(await read())).toMatchObject({ read: [0], reading: false, failed: 'mail.notRead', meetings: [{ id: 'W' }, { id: 'next' }] });
  expect(ids(await read(2027, 0))).toEqual(['next']);
  h.asked = [];
  for (let i = 0; i < 20; i++) { await wait(MIN / 2); get(); }
  expect([h.asked.length, h.logs]).toEqual([10, ['mail: the calendar not read (no answer)']]);
  await wait(MIN);
  expect(get()).toMatchObject({ failed: 'mail.notRead', reading: true }); // the word stays while it is tried once more
  await wait(MIN);
  gives(meeting('A'));
  expect(await read()).toMatchObject({ failed: '', meetings: [{ id: 'A' }] });
  expect(h.logs.at(-1)).toBe('mail: the calendar read, 1 meetings');
});
test('a month read before, no answer now: as it was, with its time', async () => {
  gives(meeting('A'));
  await read();
  h.answer = () => ({ status: 503, text: '' });
  await wait(5 * MIN);
  expect(brief(await read())).toMatchObject({ read: [START], failed: 'mail.notRead', meetings: [{ id: 'A' }] });
  expect(h.logs.at(-1)).toBe('mail: the calendar not read (503)');
});
test('an answer that is no calendar, a failure on the way: not read, never «no meetings»', async () => {
  h.answer = () => ({ status: 200, text: 'null' });
  expect(brief(await read())).toMatchObject({ read: [0], failed: 'mail.notRead' });
  h.answer = () => { throw new Error('broken'); };
  expect(brief(await read(2027, 0))).toMatchObject({ read: [0], reading: false, failed: 'mail.notRead' });
});
test('the reminders have read their week since: its days are as they know them, the rest of the month as it was', async () => {
  gives(meeting('gone'), meeting('stays', { start: at(24, 10), end: at(24, 11) }), meeting('past', { start: at(10, 10), end: at(10, 11) }), meeting('trip', { allDay: true, start: at(21), end: at(25) }));
  await read();
  h.answer = () => null;
  await wait(60 * MIN);
  h.week = [meeting('gone', { cancelled: true }), meeting('stays', { start: at(24, 15), end: at(24, 16) }), meeting('added', { start: at(25, 9), end: at(25, 10) })];
  h.weekAt = START + 50 * MIN;
  const got = await read();
  expect(got.meetings.map(m => [m.id, new Date(m.start).getDate(), new Date(m.start).getHours()])).toEqual([['past', 10, 10], ['stays', 24, 15], ['added', 25, 9]]);
  const seen = (d: number) => got.read[monthDays(2026, 11).indexOf(at(d))];
  expect([22, 23, 30, 31].map(seen)).toEqual([START, h.weekAt, h.weekAt, START]);
  gives(meeting('new')); // the month read after the week: it is the newer one
  await wait(MIN);
  expect(brief(await read())).toMatchObject({ read: [START + 61 * MIN], meetings: [{ id: 'new' }] });
});
test('a long one of the kept week is on its later days too, and those are still not read', async () => {
  h.week = [meeting('leave', { allDay: true, start: at(24), end: new Date(2027, 0, 9).getTime() })];
  h.weekAt = START;
  const got = await read(2027, 0), days = monthDays(2027, 0);
  expect([ids(got), got.read[days.indexOf(at(30))], got.read[days.indexOf(new Date(2027, 0, 5).getTime())]]).toEqual([['leave'], START, 0]);
});
test('the mail answers again, or has a new password: asked at once, not a minute later', async () => {
  await read();
  await wait(5_000);
  expect([get().reading, h.asked.length]).toEqual([false, 1]);
  h.back = Date.now();
  await wait(1_000);
  gives(meeting('A'));
  expect([ids(await read()), h.asked.length]).toEqual([['A'], 2]);
});
test('nobody sees it: another tab of the panel, the window in the tray: nothing is asked for', async () => {
  gives(meeting('A'));
  await read();
  await wait(10 * MIN);
  h.tab = 'drafts'; get();
  h.tab = 'notices'; h.seen = false; get();
  expect(h.asked.length).toBe(1);
  h.seen = true;
  expect([get().reading, h.asked.length]).toEqual([true, 2]);
});
test('a refused password is told from no answer', async () => {
  h.bad = true;
  expect(brief(await read())).toMatchObject({ read: [0], failed: 'mail.refused' });
  h.site = null; // Windows no longer gives the login back
  expect(brief(get())).toEqual({ meetings: [], read: [0], reading: false, failed: 'mail.refused' });
});
test('not shown: cancelled by the mark or by the word, declined; not answered yet: shown', async () => {
  h.week = [meeting('mark', { cancelled: true }), meeting('W')];
  expect(ids(await read())).toEqual(['W']);
  gives(meeting('mark', { cancelled: true }), meeting('word', { subject: 'Скасовано: Звіт' }), meeting('no', { response: 'Decline' }),
    meeting('maybe', { response: 'Tentative' }), meeting('new', { response: 'NoResponseReceived' }));
  await wait(MIN);
  expect(ids(await read())).toEqual(['maybe', 'new']);
});
test('another mailbox, or none: nothing of the one before', async () => {
  gives(meeting('A'));
  await read();
  h.site = { url: 'https://mail.example.test/owa/', savedAt: 2 };
  expect(brief(get())).toMatchObject({ meetings: [], read: [0], reading: true });
  await wait(0);
  h.site = null;
  h.asked = [];
  expect([brief(get()), h.asked]).toEqual([{ meetings: [], read: [0], reading: false, failed: 'mail.notRead' }, []]);
});
test('a login changed while a month is read: its answer is not the new mailbox\'s', async () => {
  h.answer = slow({ status: 200, text: JSON.stringify([meeting('old')]) });
  get();
  h.site = { url: 'https://mail.example.test/owa/', savedAt: 2 };
  gives(meeting('A'));
  get();
  await wait(20_000);
  expect(ids(get())).toEqual(['A']);
});
test('join: by the link the reminders know, not while the user is in it; opened by the id alone, a double click once', async () => {
  gives(meeting('A'), meeting('B', { subject: 'Планування' }), meeting('C'));
  h.week = [meeting('A', { link: TEAMS }), meeting('B', { subject: 'Планування', link: 'https://zoom.us/j/1' }), meeting('C', { link: '' })];
  h.inIt = 'Планування';
  const got = await read();
  expect(got.meetings.map(m => [m.id, m.join])).toEqual([['A', true], ['B', false], ['C', false]]);
  expect(JSON.stringify(got)).not.toContain('https:');
  const join = (id: string) => h.handlers['calendar:join']!({}, id);
  join('A'); join('A'); join('C'); join('none');
  expect(h.opened).toEqual([TEAMS]);
  await wait(1_000);
  join('A'); join('B');
  expect(h.opened).toEqual([TEAMS, TEAMS, 'https://zoom.us/j/1']);
});
test('the log: how many, never which', async () => {
  gives(meeting('A', { subject: 'Таємне' }), meeting('B', { cancelled: true }));
  await read();
  h.handlers['calendar:join']!({}, 'A');
  expect(h.logs).toEqual(['mail: the calendar read, 1 meetings']);
});

// ---------- several mailboxes ----------
const answers = (...list: MailMeeting[]) => () => ({ status: 200, text: JSON.stringify(list) });
test('two calendars: one list by the time, each meeting with its mailbox; one asks nothing of the other', async () => {
  gives(meeting('W', { start: at(23, 16) }));
  h.more = { id: 2, answer: answers(meeting('H', { start: at(23, 9), end: at(23, 10) }), meeting('all', { allDay: true, start: at(23), end: at(24) })) };
  const got = await read();
  expect(got.meetings.map(m => [m.id, m.box])).toEqual([['all', 'Gmail'], ['H', 'Gmail'], ['W', 'Робоча']]);
  expect([brief(got).read, got.reading, got.failed, h.asked.length]).toEqual([[START], false, '', 1]);
  expect(h.logs).toEqual(['mail (exchange): the calendar read, 1 meetings', 'mail (gmail): the calendar read, 2 meetings']);
});
test('one not read: its days are not, the word is why, the other\'s meetings are there at once', async () => {
  h.answer = slow(null); // no VPN: 15 s
  h.more = { id: 2, answer: answers(meeting('H')) };
  get();
  await wait(0);
  expect([ids(get()), brief(get())]).toEqual([['H'], expect.objectContaining({ read: [0], reading: true, failed: '' })]);
  await wait(15_000);
  expect(brief(get())).toMatchObject({ read: [0], reading: false, failed: 'mail.notRead', meetings: [{ id: 'H' }] });
  h.more.bad = true;
  h.more.answer = () => null;
  gives(meeting('W'));
  await wait(5 * MIN);
  expect(brief(await read())).toMatchObject({ read: [START], failed: 'mail.refused', meetings: [{ id: 'W' }, { id: 'H' }] }); // as old as the older one
});
test('a mailbox without a calendar: never asked for one, the days are the other\'s', async () => {
  gives(meeting('W'));
  h.more = { id: 2, calendar: false, answer: () => { throw new Error('asked'); } };
  const got = await read();
  expect(brief(got)).toMatchObject({ read: [START], failed: '', meetings: [{ id: 'W' }] });
  expect(got.meetings[0]).not.toHaveProperty('box'); // the only calendar: nothing to tell apart
  expect(h.logs).toEqual(['mail (exchange): the calendar read, 1 meetings']);
});
