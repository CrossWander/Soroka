// A calendar by its secret iCal link (src/icalLink.ts): how the file is asked for, when it is worked out again, and what goes wrong
// with it. net.request is stood in for; the thread too, by the same work done here. The meetings themselves: test/ical.test.ts.
process.env.TZ = 'Europe/Kyiv';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Job } from '../src/ical';

const h = vi.hoisted(() => ({ asked: [] as any[], answer: (_r: any): unknown => null, jobs: [] as unknown[], ended: 0, work: 'done' as 'done' | 'silent' | 'error' | 'exit', logs: [] as string[] }));
vi.mock('electron', () => ({ net: { request: (o: object) => {
  const on: Record<string, (...a: unknown[]) => void> = {}, part: Record<string, (x?: unknown) => void> = {};
  const r = { ...o, aborted: false, followed: 0, on: (ev: string, fn: () => void) => { on[ev] = fn; }, abort() { r.aborted = true; }, followRedirect() { r.followed++; }, end() { h.asked.push(r); queueMicrotask(() => h.answer(r)); },
    emit: (ev: string, ...a: unknown[]) => on[ev]!(...a), begin(statusCode: number) { on.response!({ statusCode, on: (ev: string, fn: () => void) => { part[ev] = fn; } }); return part; } };
  return r;
} } }));
vi.mock('node:worker_threads', async () => {
  const { meetingsIn } = await import('../src/ical');
  class Worker {
    on: Record<string, (x?: unknown) => void> = {};
    constructor(file: string, { workerData }: { workerData: Job }) {
      if (!/icalWorker\.js$/.test(file)) throw new Error(file);
      h.jobs.push(workerData);
      queueMicrotask(() => { if (h.work === 'done') this.on.message!(meetingsIn(workerData)); else if (h.work === 'error') this.on.error!(new Error('x')); if (h.work !== 'silent') this.on.exit!(0); });
    }
    once(ev: string, fn: (x?: unknown) => void) { this.on[ev] = fn; }
    async terminate() { h.ended++; }
  }
  return { Worker, default: { Worker } };
});
import { icalLink, linkUrl } from '../src/icalLink';

const SECRET = 'private-0123456789abcdef', LINK = `https://calendar.example.test/ical/olena/${SECRET}/basic.ics`, NOW = new Date(2026, 11, 24, 9, 0).getTime();
const login = { kind: 'gmail' as const, url: '', user: 'olena@gmail.com', password: '', ical: LINK, since: 5 };
const file = (stamp = '1', subject = 'Звіт', more = '') => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTAMP:2026122${stamp}T000000Z\r\nUID:a\r\nDTSTART:20261224T100000Z\r\nDTEND:20261224T103000Z\r\nSUMMARY:${subject}\r\n${more}END:VEVENT\r\nEND:VCALENDAR\r\n`;
const gives = (text: string, status = 200) => { h.answer = r => { const file = r.begin(status); if (!r.aborted) { file.data(Buffer.from(text)); file.end(); } }; };
const day = (n: number) => new Date(2026, 11, n);
const box = () => icalLink(login, line => { h.logs.push(line); });
const MIN = 60_000, later = (ms: number) => vi.setSystemTime(Date.now() + ms);
beforeEach(() => { vi.useFakeTimers({ now: NOW }); Object.assign(h, { asked: [], jobs: [], ended: 0, work: 'done', logs: [] }); gives(file()); });
afterEach(() => { vi.useRealTimers(); expect(h.logs.join()).not.toMatch(/private-|calendar\.example|olena|Звіт/); });

test('the link as typed: https alone, webcal is the same', () => {
  expect([` ${LINK} `, LINK.replace('https', 'webcal'), LINK.replace('https', 'WebCal')].map(linkUrl)).toEqual([LINK, LINK, LINK]);
  for (const no of ['http://calendar.example.test/a.ics', 'file:///c:/a.ics', 'calendar.example.test/a.ics', '', 'https://']) expect(() => linkUrl(no), no).toThrow();
});

test('the meetings of the days asked for; no cookies, nothing kept on the disk', async () => {
  const r = await box().meetings(day(24), day(25));
  expect(r).toMatchObject({ why: 'OK', signIn: 'taken', value: [{ subject: 'Звіт', start: Date.UTC(2026, 11, 24, 10), link: '' }] });
  expect(h.asked).toMatchObject([{ url: LINK, credentials: 'omit', cache: 'no-store', redirect: 'manual' }]);
  expect(h.jobs).toMatchObject([{ from: +day(24), to: +day(25), user: 'olena@gmail.com', gmail: true, of: 5 }]);
  expect(h.ended).toBe(1); // no thread stays
  expect((await box().meetings(day(26), day(27)))!.value).toEqual([]);
});

test('asked for once in 55 s; worked out again only for other days or once it changed, the time of the answer aside', async () => {
  const b = box(), sizes = () => [h.asked.length, h.jobs.length];
  await b.meetings(day(24), day(25));
  await b.meetings(day(24), day(31));
  await b.meetings(day(24), day(25));
  expect(sizes()).toEqual([1, 2]);
  later(10 * MIN);
  gives(file('2')); // Google writes there when it answered
  await b.meetings(day(24), day(25));
  expect(sizes()).toEqual([2, 2]);
  later(MIN);
  gives(file('3', 'Звіт, перенесено'));
  expect((await b.meetings(day(24), day(25)))!.value![0]!.subject).toBe('Звіт, перенесено');
  expect(sizes()).toEqual([3, 3]);
});

test('no answer: none, tried at the next question; its code to the log once, till it is back', async () => {
  const b = box(), ask = () => b.meetings(day(24), day(25));
  h.answer = r => { r.emit('error', new Error(`net::ERR_NAME_NOT_RESOLVED ${LINK}`)); };
  expect([await ask(), await ask(), h.asked.length]).toEqual([null, null, 2]);
  expect(h.logs).toEqual(['no connection to the calendar (ERR_NAME_NOT_RESOLVED)']);
  gives(file());
  expect((await ask())!.value).toHaveLength(1);
  h.answer = r => { r.begin(200).error(new Error(LINK)); };
  later(MIN);
  expect([await ask(), h.logs.at(-1)]).toEqual([null, 'no connection to the calendar (ERR_LOST)']);
});

test('led to another place: followed over https alone', async () => {
  const ask = () => box().meetings(day(24), day(25));
  h.answer = r => { r.emit('redirect', 302, 'GET', 'https://other.example.test/a.ics'); const f = r.begin(200); f.data(Buffer.from(file())); f.end(); };
  expect([(await ask())!.value!.length, h.asked[0].followed]).toEqual([1, 1]);
  h.answer = r => { r.emit('redirect', 302, 'GET', 'http://other.example.test/a.ics'); };
  expect([await ask(), h.asked[1].followed, h.asked[1].aborted, h.logs]).toEqual([null, 0, true, ['no connection to the calendar (ERR_NOT_HTTPS)']]);
});

test('silent for 15 s, before the answer or in the middle of the file: none', async () => {
  for (const answer of [() => {}, (r: any) => { r.begin(200).data(Buffer.from('BEGIN:VCALENDAR')); }]) {
    h.answer = answer;
    const asked = box().meetings(day(24), day(25));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await asked).toBeNull();
    expect(h.asked.at(-1).aborted).toBe(true);
  }
});

test('refused or not a calendar: said so and asked again after 10 minutes; the server\'s own trouble is no refusal', async () => {
  for (const [text, status, why, signIn] of [['', 404, '404', 'refused'], ['', 410, '410', 'refused'], ['', 403, '403', 'refused'], ['', 401, '401', 'refused'], ['<!doctype html><title>Календар</title>', 200, 'page', 'refused'],
    ['', 503, '503', undefined], ['', 429, '429', undefined]] as const) {
    const b = box(), n = h.asked.length, ask = () => b.meetings(day(24), day(25)), expected = { value: null, why, ...(signIn ? { signIn } : {}) };
    gives(text, status);
    expect(await ask()).toEqual(expected);
    later(9 * MIN);
    expect(await ask()).toEqual(expected);
    expect(h.asked.length - n).toBe(1);
    later(MIN);
    gives(file());
    expect((await ask())!.value).toHaveLength(1);
  }
  gives(`\uFEFF${file()}`); // some begin with a mark of their encoding
  expect((await box().meetings(day(24), day(25)))!.value).toHaveLength(1);
});

test('a file over 20 MB is cut off, not read to its end', async () => {
  let given = 0;
  h.answer = r => { const f = r.begin(200); while (!r.aborted && given < 50) { given++; f.data(Buffer.alloc(1024 * 1024, 32)); } };
  expect(await box().meetings(day(24), day(25))).toEqual({ value: null, why: 'big' });
  expect(given).toBe(21);
});

test('a thread that takes over 30 s is ended, one that fails is none; neither is tried again for 10 minutes', async () => {
  for (const [work, why] of [['silent', 'slow'], ['error', 'broken'], ['exit', 'broken']] as const) {
    const b = box(), ask = () => b.meetings(day(24), day(25));
    Object.assign(h, { work, ended: 0, jobs: [] });
    const asked = ask();
    await vi.advanceTimersByTimeAsync(30_000);
    expect([await asked, h.ended]).toEqual([{ value: null, why, signIn: 'taken' }, 1]);
    h.work = 'done';
    expect([(await ask())!.why, h.jobs.length]).toEqual([why, 1]);
    later(10 * MIN);
    expect((await ask())!.value).toHaveLength(1);
  }
});

test('the meetings that could not be read are counted in the log, once', async () => {
  const b = box();
  gives(file('1', 'Звіт', 'RRULE:FREQ=OFTEN\r\n'));
  await b.meetings(day(24), day(25));
  await b.meetings(day(24), day(26));
  expect(h.logs).toEqual(['meetings of the calendar\'s file not readable: 1']);
});

test('a big file says so, for whoever paces the questions', async () => {
  const b = box();
  expect(b.big!()).toBe(false);
  await b.meetings(day(24), day(25));
  expect(b.big!()).toBe(false);
  later(MIN);
  gives(file('1', 'Звіт', `DESCRIPTION:${'x'.repeat(2 << 20)}\r\n`));
  await b.meetings(day(24), day(25));
  expect(b.big!()).toBe(true);
});
