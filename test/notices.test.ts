// The mail's list (src/notices.ts): a week of letters and meetings, newest first, kept encrypted over a restart, each opened by its id
// alone. Made-up names and links; the encryption is a stand-in, the folder a real one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ dir: '', crypt: true, logs: [] as string[], handlers: {} as Record<string, (...a: any[]) => any>, tab: null as string | null, did: [] as unknown[][], mailboxes: [1], lost: false }));
vi.mock('electron', () => ({ shell: { openExternal: async (u: string) => { h.did.push(['browser', u]); } },
  safeStorage: { isEncryptionAvailable: () => h.crypt, encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
    decryptString: (b: Buffer) => { const s = b.toString(); if (!/^[\w+/=]+$/.test(s)) throw new Error('not ours'); return Buffer.from(s, 'base64').toString(); } } }));
vi.mock('../src/base', () => ({ file: (n: string) => path.join(h.dir, n), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message,
  handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/accounts', () => ({ accounts: () => h.mailboxes.map(id => ({ id, name: () => (h.mailboxes.length > 1 ? `Пошта ${id}` : '') })), lost: () => h.lost })); // the ids of the mailboxes connected
vi.mock('../src/panel', () => ({ get panelTab() { return h.tab; }, toPanel: (e: string) => { h.did.push(['panel', e]); } }));
vi.mock('../src/titleBar', () => ({ pushStrip: () => { h.did.push(['strip']); } }));
vi.mock('../src/letters', () => ({ letterOpened: (key: string) => { h.did.push(['looked', key]); }, markRead: (l: { of?: number; key: string }[]) => { h.did.push(['read', ...l.map(x => `${x.of} ${x.key}`)]); } }));
vi.mock('../src/linkHandler', () => ({ takeLink: (a: string) => { h.did.push(['link', a]); } }));
h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-notices-test-'));
afterAll(() => { vi.useRealTimers(); fs.rmSync(h.dir, { recursive: true, force: true }); });

const at = (hours: number, minutes = 0) => new Date(2026, 11, 23, hours, minutes).getTime(), DAY = 86_400_000;
const FILE = () => path.join(h.dir, 'notices.bin');
let n: typeof import('../src/notices');
async function restart() { vi.resetModules(); n = await import('../src/notices'); }
beforeEach(async () => {
  vi.useFakeTimers({ now: at(12), toFake: ['Date'] });
  fs.rmSync(FILE(), { force: true });
  Object.assign(h, { crypt: true, logs: [], tab: null, did: [], mailboxes: [1], lost: false });
  box = [];
  await restart();
});
const list = () => h.handlers['notices:get']() as import('../src/shared/notices').Notice[];
const open = (id: string) => h.handlers['notices:open']({}, id);
const opened = () => h.did.filter(d => !['panel', 'strip', 'looked'].includes(d[0] as string));
type L = Parameters<typeof n.putLetters>[1][number];
const one = (id: string, text = 'Глянеш до обіду?', when = Date.now(), unread = true): L => ({ key: `letter:${id}`, title: 'Олена Приклад', text, words: 'Доброго дня', at: when, unread, open: { letter: `https://mail.example.test/owa/?ItemID=${id}` } });
let box: L[] = []; // the mailbox: one more letter in it
const letter = (...a: Parameters<typeof one>) => n.putLetters(1, box = [...box.filter(l => l.key !== `letter:${a[0]}`), one(...a)]);

test('newest first by the time it came, a meeting by its card\'s; the page gets what it draws and nothing to open by itself', () => {
  letter('a', 'раз', at(10)); letter('b', 'два', at(12)); letter('c', 'три', at(11));
  vi.setSystemTime(at(13));
  n.keep({ of: 1, key: 'meeting:1', title: 'Звіт', text: '16:00', open: null });
  expect(list().map(x => [x.text, x.unread, x.opens])).toEqual([['16:00', false, false], ['два', true, true], ['три', true, true], ['раз', true, true]]);
  expect(Object.keys(list()[1]).sort()).toEqual(['at', 'id', 'kind', 'opens', 'text', 'title', 'unread', 'words']);
  expect(h.did.slice(0, 2)).toEqual([['panel', 'notices'], ['strip']]);
});
test('kept over a restart, encrypted, the first words left out; a week, 200 lines', async () => {
  letter('a', 'Глянеш до обіду?');
  expect(list()[0].words).toBe('Доброго дня');
  const bin = fs.readFileSync(FILE(), 'utf8');
  expect(bin).not.toMatch(/Олена|Глянеш/);
  expect(Buffer.from(bin, 'base64').toString()).not.toContain('Доброго');
  await restart();
  expect([list().map(x => [x.text, x.words]), n.mailUnread()]).toEqual([[['Глянеш до обіду?', undefined]], 1]);
  n.putLetters(1, [one('a'), ...Array.from({ length: 200 }, (_, i) => one(`m${i}`, `m${i}`, at(12) + i + 1))]);
  await restart();
  expect([list().length, list().some(x => x.text === 'Глянеш до обіду?'), list()[0].text]).toEqual([200, false, 'm199']);
  vi.setSystemTime(at(12) + 7 * DAY + 100);
  expect(list().length).toBe(100);
  vi.setSystemTime(at(12) + 8 * DAY);
  expect([list(), n.mailUnread()]).toEqual([[], 0]);
});
test('Windows cannot encrypt: the list in memory, no file at all', () => {
  h.crypt = false;
  letter('a');
  expect([list().length, fs.readdirSync(h.dir)]).toEqual([1, []]);
});
test('the kept file not readable, or not a list: empty, said once, and it goes on', async () => {
  for (const bin of ['\u0000\u0001 cut', Buffer.from('{}').toString('base64'), Buffer.from('[1,null,{"id":"x"}]').toString('base64')]) {
    fs.writeFileSync(FILE(), bin);
    h.logs = [];
    await restart();
    expect([list(), n.mailUnread(), list(), h.logs.length]).toEqual([[], 0, [], 1]);
    letter('a');
    expect(list().length).toBe(1);
  }
});
test('a click opens what the line is about', async () => {
  const lines: [string, import('../src/notices').NoticeOpen, unknown[] | null][] = [
    ['letter', { letter: 'https://mail.example.test/owa/?ItemID=A' }, ['browser', 'https://mail.example.test/owa/?ItemID=A']],
    ['teams', { meeting: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_A%40thread.v2/0' }, ['link', 'msteams://teams.microsoft.com/l/meetup-join/19%3ameeting_A%40thread.v2/0']],
    ['zoom', { meeting: 'https://us02web.zoom.us/j/123' }, ['browser', 'https://us02web.zoom.us/j/123']],
    ['nothing', null, null]];
  for (const [key, what, did] of lines) {
    if (key === 'letter') n.putLetters(1, [{ ...one('A'), title: key }]); else n.keep({ of: 1, key, title: key, text: '', open: what });
    h.did = [];
    await open(list().find(x => x.title === key)!.id);
    expect(opened(), key).toEqual(did ? [did] : []);
    expect(h.did.filter(d => d[0] === 'looked'), key).toEqual(key === 'letter' ? [['looked', 'letter:A']] : []); // it is read now: the list shows it
  }
});
test('marked read: the unread letters among the lines the page names, whose they are with them; nothing else, nothing by itself', () => {
  h.mailboxes = [1, 2];
  n.putLetters(1, [one('a'), one('b', 'два', at(11), false), one('c', 'три', at(10))]);
  n.putLetters(2, [one('d', 'чотири', at(9))]);
  n.keep({ of: 1, key: 'meeting:1', title: 'Звіт', text: '16:00', open: null });
  const id = (text: string) => list().find(x => x.text === text)!.id, read = (ids: unknown) => { h.did = []; h.handlers['notices:read']({}, ids); return h.did.filter(d => d[0] === 'read').flatMap(d => d.slice(1)); };
  expect(read([id('Глянеш до обіду?'), id('два'), id('чотири'), id('16:00'), 'x'])).toEqual(['1 letter:a', '2 letter:d']);
  expect([read([]), read(['x']), read(undefined)]).toEqual([[], [], []]);
});
test('pressed twice: opened once; a line gone or unknown: nothing', async () => {
  letter('a');
  const { id } = list()[0];
  await open(id); await open(id);
  expect(opened().length).toBe(1);
  vi.setSystemTime(at(12) + 5_000);
  await open(id);
  expect(opened().length).toBe(2);
  vi.setSystemTime(at(12) + 8 * DAY);
  h.did = [];
  await open(id); await open('x'); await open(undefined as never);
  expect(opened()).toEqual([]);
});
test('dropped with the mail\'s login: no lines, no file, no count', () => {
  letter('a');
  n.keep({ of: 1, key: 'meeting:1', title: 'Звіт', text: '16:00', open: null });
  expect(list().length).toBe(2);
  h.did = [];
  h.mailboxes = [];
  n.dropNotices();
  expect([list(), fs.existsSync(FILE()), n.mailUnread(), h.did]).toEqual([[], false, 0, [['panel', 'notices'], ['strip']]]);
});
test('the disk refuses: said in the log, the list goes on; nothing of a line is ever logged', async () => {
  fs.mkdirSync(`${FILE()}.tmp`); // the new file's place taken by a folder
  letter('secret');
  expect(list().length).toBe(1);
  await open(list()[0].id);
  fs.rmdirSync(`${FILE()}.tmp`);
  letter('b');
  await restart();
  expect(list().length).toBe(2);
  expect(h.logs.length).toBeGreaterThan(0);
  expect(h.logs.join('\n')).not.toMatch(/Олена|Глянеш|secret|example/);
});
// the review of 2026-12-23: what a line opens went to the page inside its id; one kept so by the build before too
test('the page gets nothing of what a line opens, not in its id either; each line its own, also after a restart', async () => {
  letter('secret', 'раз'); letter('secret2', 'два');
  const kept = JSON.parse(Buffer.from(fs.readFileSync(FILE(), 'utf8'), 'base64').toString());
  fs.writeFileSync(FILE(), Buffer.from(JSON.stringify(kept.map((x: object) => ({ ...x, id: '1:letter:secret' })))).toString('base64'));
  for (const again of [false, true]) {
    if (again) await restart();
    expect([JSON.stringify(list()).includes('secret'), new Set(list().map(x => x.id)).size]).toEqual([false, 2]);
  }
  h.did = [];
  await open(list().find(x => x.text === 'два')!.id);
  expect(opened()).toEqual([['browser', 'https://mail.example.test/owa/?ItemID=secret2']]);
});
// The list had messages, mentions and missed calls too for a day (the user, 2026-12-23: «есть в тимс»)
test('messages and calls kept by the build before: gone from the list and from the disk at the first look', async () => {
  letter('a');
  const read = () => JSON.parse(Buffer.from(fs.readFileSync(FILE(), 'utf8'), 'base64').toString()) as { kind: string }[], [first] = read();
  fs.writeFileSync(FILE(), Buffer.from(JSON.stringify([{ ...first, kind: 'message', open: { chat: '19:x@thread.v2' } }, { ...first, kind: 'call', open: 'teams' }, first])).toString('base64'));
  h.logs = [];
  await restart();
  expect([n.mailUnread(), read().map(x => x.kind), list().map(x => x.kind), h.logs]).toEqual([1, ['letter'], ['letter'], []]);
});
// a scanner or a backup holds the file for a moment: the other mailbox's lines came back with the next start
test('dropped while another program holds the file: said once, gone once it lets go', async () => {
  vi.useFakeTimers({ now: at(12), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  letter('a');
  const bin = fs.readFileSync(FILE());
  fs.rmSync(FILE()); fs.mkdirSync(FILE()); // cannot be removed as a file
  h.mailboxes = [];
  n.dropNotices();
  vi.advanceTimersByTime(30_000);
  expect([list(), h.logs.filter(l => l.includes('not kept')).length]).toEqual([[], 1]);
  fs.rmdirSync(FILE()); fs.writeFileSync(FILE(), bin);
  vi.advanceTimersByTime(10_000);
  await restart();
  expect([list(), fs.existsSync(FILE())]).toEqual([[], false]);
});
test('the new file cannot take the old one\'s place (held open): written over it', async () => {
  letter('a', 'раз');
  const held = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('EPERM'); });
  letter('b', 'два');
  held.mockRestore();
  expect(fs.readdirSync(h.dir)).toEqual(['notices.bin']);
  await restart();
  expect(list().length).toBe(2);
});

// ---------- several mailboxes ----------
test('two mailboxes: one list by the time, each line with whose it is, the unread of both counted; one put anew leaves the other\'s', () => {
  letter('a', 'раз', at(10));
  expect(list()[0]).not.toHaveProperty('box'); // the only one: not said
  h.mailboxes = [1, 2];
  n.putLetters(2, [one('b', 'два', at(11)), one('c', 'три', at(9), false)]);
  n.keep({ of: 2, key: 'meeting:1', title: 'Звіт', text: '16:00', open: null });
  expect([list().map(x => [x.text, x.box]), n.mailUnread()]).toEqual([[['16:00', 'Пошта 2'], ['два', 'Пошта 2'], ['раз', 'Пошта 1'], ['три', 'Пошта 2']], 2]);
  n.putLetters(2, []);
  expect(list().map(x => x.text)).toEqual(['16:00', 'раз']);
  n.putLetters(1, []);
  expect(list().map(x => x.text)).toEqual(['16:00']);
});
test('one mailbox removed takes its lines alone, from the disk too; those the build before kept are the first one\'s', async () => {
  letter('a');
  n.keep({ of: 1, key: 'meeting:1', title: 'Звіт', text: '16:00', open: null });
  const kept = JSON.parse(Buffer.from(fs.readFileSync(FILE(), 'utf8'), 'base64').toString()) as object[];
  fs.writeFileSync(FILE(), Buffer.from(JSON.stringify(kept.map(x => ({ ...x, of: undefined })))).toString('base64'));
  h.mailboxes = [1, 2];
  await restart();
  n.putLetters(2, [one('b', 'два')]);
  expect(list().filter(x => x.box === 'Пошта 1').length).toBe(2);
  h.mailboxes = [2];
  n.dropNotices();
  await restart();
  expect([list().map(x => x.text), n.mailUnread()]).toEqual([['два'], 1]);
});
test('the logins not readable for now: nothing dropped', async () => {
  letter('a');
  Object.assign(h, { mailboxes: [], lost: true });
  await restart();
  expect([list().length, n.mailUnread()]).toEqual([1, 1]);
  Object.assign(h, { mailboxes: [7], lost: false }); // another one saved in their place
  expect([list(), fs.existsSync(FILE())]).toEqual([[], false]);
});
