// The list of what came (src/notices.ts): a week of lines, newest first, kept encrypted over a restart, each opened by its id
// alone. Made-up names and links; the encryption is a stand-in, the folder a real one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ dir: '', crypt: true, logs: [] as string[], handlers: {} as Record<string, (...a: any[]) => any>, tab: null as string | null, did: [] as unknown[][] }));
vi.mock('electron', () => ({ shell: { openExternal: async (u: string) => { h.did.push(['browser', u]); } },
  safeStorage: { isEncryptionAvailable: () => h.crypt, encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
    decryptString: (b: Buffer) => { const s = b.toString(); if (!/^[\w+/=]+$/.test(s)) throw new Error('not ours'); return Buffer.from(s, 'base64').toString(); } } }));
vi.mock('../src/base', () => ({ file: (n: string) => path.join(h.dir, n), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message,
  handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/panel', () => ({ get panelTab() { return h.tab; }, toPanel: (e: string) => { h.did.push(['panel', e]); } }));
vi.mock('../src/titleBar', () => ({ pushStrip: () => { h.did.push(['strip']); } }));
vi.mock('../src/teamsWindow', () => ({ openInTeams: (...a: unknown[]) => { h.did.push(['chat', ...a]); }, openActivity: (id: string) => { h.did.push(['activity', id]); }, showTeams: () => { h.did.push(['teams']); } }));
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
  Object.assign(h, { crypt: true, logs: [], tab: null, did: [] });
  await restart();
});
const list = () => h.handlers['notices:get']() as import('../src/shared/notices').Notice[];
const open = (id: string) => h.handlers['notices:open']({}, id);
const opened = () => h.did.filter(d => !['panel', 'strip'].includes(d[0] as string));
const message = (chat: string, text = 'Глянеш до обіду?', when?: number) => n.keep({ key: `chat:${chat}`, kind: 'message', title: 'Олена Приклад', text, at: when, open: { chat, text } });

test('newest first by the time it came; the page gets what it draws and nothing to open by itself', () => {
  message('a', 'раз', at(10)); message('b', 'два', at(12)); message('c', 'три', at(11));
  n.keep({ key: 'meeting:1', kind: 'meeting', title: 'Звіт', text: '16:00', at: at(9), open: null });
  expect(list().map(x => [x.text, x.fresh, x.opens])).toEqual([['два', true, true], ['три', true, true], ['раз', true, true], ['16:00', true, false]]);
  expect(Object.keys(list()[0]).sort()).toEqual(['at', 'fresh', 'id', 'kind', 'opens', 'text', 'title']);
  expect(h.did.slice(0, 2)).toEqual([['panel', 'notices'], ['strip']]);
});
test('one line for a chat while it is new; once looked at, a line of its own again', () => {
  message('a', 'раз', at(10)); message('a', 'два', at(11));
  expect(list().map(x => [x.text, x.at])).toEqual([['два', at(11)]]);
  n.noticesSeen();
  message('a', 'три', at(12));
  expect(list().map(x => [x.text, x.fresh])).toEqual([['три', true], ['два', false]]);
});
test('the dot: something came and was not looked at — also a letter older than the last look', () => {
  expect(n.bellDot()).toBe(false);
  message('a');
  expect(n.bellDot()).toBe(true);
  h.tab = 'notices';
  expect(n.bellDot()).toBe(false);
  h.tab = null;
  n.noticesSeen();
  expect(n.bellDot()).toBe(false);
  n.keep({ key: 'letter:1', kind: 'letter', title: 'Олена', text: 'Договір', at: at(11), open: { letter: 'https://mail.example.test/owa/?id=1' } });
  expect([n.bellDot(), list().map(x => x.fresh)]).toEqual([true, [false, true]]);
});
test('kept over a restart, encrypted; a week, 200 lines', async () => {
  message('a', 'Глянеш до обіду?');
  const bin = fs.readFileSync(FILE(), 'utf8');
  expect(bin).not.toMatch(/Олена|Глянеш/);
  await restart();
  expect([list().map(x => x.text), n.bellDot()]).toEqual([['Глянеш до обіду?'], true]);
  h.crypt = false; // in memory: 200 writes took the disk 5 s at times
  for (let i = 0; i < 199; i++) message(`m${i}`, `m${i}`, at(12) + i + 1);
  h.crypt = true;
  message('m199', 'm199', at(12) + 200);
  await restart();
  expect([list().length, list().some(x => x.text === 'Глянеш до обіду?'), list()[0].text]).toEqual([200, false, 'm199']);
  vi.setSystemTime(at(12) + 7 * DAY + 100);
  expect(list().length).toBe(100);
  vi.setSystemTime(at(12) + 8 * DAY);
  expect([list(), n.bellDot()]).toEqual([[], false]);
});
test('Windows cannot encrypt: the list in memory, no file at all', () => {
  h.crypt = false;
  message('a');
  expect([list().length, fs.readdirSync(h.dir)]).toEqual([1, []]);
});
test('the kept file not readable, or not a list: empty, said once, and it goes on', async () => {
  for (const bin of ['\u0000\u0001 cut', Buffer.from('{}').toString('base64'), Buffer.from('[1,null,{"id":"x"}]').toString('base64')]) {
    fs.writeFileSync(FILE(), bin);
    h.logs = [];
    await restart();
    expect([list(), n.bellDot(), list(), h.logs.length]).toEqual([[], false, [], 1]);
    message('a');
    expect(list().length).toBe(1);
  }
});
test('a click opens what the line is about', async () => {
  const lines: [string, import('../src/notices').NoticeOpen, unknown[] | null][] = [
    ['chat', { chat: '19:x@thread.v2', text: 'Привіт' }, ['chat', '19:x@thread.v2', { text: 'Привіт', time: '' }]],
    ['call', { chat: '19:y@thread.v2' }, ['chat', '19:y@thread.v2', undefined]],
    ['mention', { activity: '176' }, ['activity', '176']],
    ['letter', { letter: 'https://mail.example.test/owa/?ItemID=A' }, ['browser', 'https://mail.example.test/owa/?ItemID=A']],
    ['teams', { meeting: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_A%40thread.v2/0' }, ['link', 'msteams://teams.microsoft.com/l/meetup-join/19%3ameeting_A%40thread.v2/0']],
    ['zoom', { meeting: 'https://us02web.zoom.us/j/123' }, ['browser', 'https://us02web.zoom.us/j/123']],
    ['post', 'teams', ['teams']],
    ['nothing', null, null]];
  for (const [key, what, did] of lines) {
    n.keep({ key, kind: 'message', title: key, text: '', open: what });
    h.did = [];
    await open(list().find(x => x.title === key)!.id);
    expect(opened(), key).toEqual(did ? [did] : []);
  }
});
test('pressed twice: opened once; a line gone or unknown: nothing', async () => {
  message('a');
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
test('cleared: no lines, no file, no dot; a kind dropped: the others stay', () => {
  message('a');
  n.keep({ key: 'letter:1', kind: 'letter', title: 'Олена', text: 'Договір', open: { letter: 'https://mail.example.test/owa/' } });
  n.keep({ key: 'meeting:1', kind: 'meeting', title: 'Звіт', text: '16:00', open: null });
  n.dropNotices(['letter', 'meeting']);
  expect(list().map(x => x.kind)).toEqual(['message']);
  h.did = [];
  h.handlers['notices:clear']();
  expect([list(), fs.existsSync(FILE()), n.bellDot(), h.did]).toEqual([[], false, false, [['panel', 'notices'], ['strip']]]);
});
test('the disk refuses: said in the log, the list goes on; nothing of a line is ever logged', async () => {
  fs.mkdirSync(`${FILE()}.tmp`); // the new file's place taken by a folder
  message('19:secret@thread.v2');
  expect(list().length).toBe(1);
  await open(list()[0].id);
  fs.rmdirSync(`${FILE()}.tmp`);
  message('b');
  await restart();
  expect(list().length).toBe(2);
  expect(h.logs.length).toBeGreaterThan(0);
  expect(h.logs.join('\n')).not.toMatch(/Олена|Глянеш|secret|thread/);
});
// the review of 2026-12-23: a chat's id went to the page inside its line's id; one kept so by the build before too
test('the page gets no chat id, not in a line\'s id either; each line its own, also after a restart', async () => {
  message('19:secret@thread.v2', 'раз'); n.noticesSeen(); message('19:secret@thread.v2', 'два');
  const kept = JSON.parse(Buffer.from(fs.readFileSync(FILE(), 'utf8'), 'base64').toString());
  fs.writeFileSync(FILE(), Buffer.from(JSON.stringify(kept.map((x: object) => ({ ...x, id: '1:chat:19:secret@thread.v2' })))).toString('base64'));
  for (const again of [false, true]) {
    if (again) await restart();
    expect([JSON.stringify(list()).includes('secret'), new Set(list().map(x => x.id)).size]).toEqual([false, 2]);
  }
  h.did = [];
  await open(list().find(x => x.text === 'два')!.id);
  expect(opened()).toEqual([['chat', '19:secret@thread.v2', { text: 'два', time: '' }]]);
});
test('a line never without a name', () => {
  n.keep({ key: 'x', kind: 'message', title: ' ', text: 'глянь', open: null });
  expect(list()[0].title).toBe('Teams');
});
// a scanner or a backup holds the file for a moment: what the user cleared came back with the next start
test('cleared while another program holds the file: said once, gone once it lets go', async () => {
  vi.useFakeTimers({ now: at(12), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  message('a');
  const bin = fs.readFileSync(FILE());
  fs.rmSync(FILE()); fs.mkdirSync(FILE()); // cannot be removed as a file
  h.handlers['notices:clear']();
  vi.advanceTimersByTime(30_000);
  expect([list(), h.logs.filter(l => l.includes('not kept')).length]).toEqual([[], 1]);
  fs.rmdirSync(FILE()); fs.writeFileSync(FILE(), bin);
  vi.advanceTimersByTime(10_000);
  await restart();
  expect([list(), fs.existsSync(FILE())]).toEqual([[], false]);
});
test('the new file cannot take the old one\'s place (held open): written over it', async () => {
  message('a', 'раз');
  const held = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('EPERM'); });
  message('b', 'два');
  held.mockRestore();
  expect(fs.readdirSync(h.dir)).toEqual(['notices.bin']);
  await restart();
  expect(list().length).toBe(2);
});
