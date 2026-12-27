// What Soroka keeps between its starts (src/base.ts, the real one here): the cards, summaries and calls encrypted in texts.bin, the rest in
// state.json. Encryption works only once the app is ready: h.go.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ dir: '', go: () => {}, ready: false, crypt: true, sealed: 0 }));
vi.mock('electron', () => ({
  app: { getPath: (n: string) => (n === 'userData' ? h.dir : `${h.dir}-none`), requestSingleInstanceLock: () => true, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} },
    isReady: () => h.ready, whenReady: () => new Promise<void>(r => { h.go = () => { h.ready = true; r(); }; }) },
  ipcMain: { handle() {} }, nativeTheme: {}, nativeImage: { createFromBuffer: () => ({ addRepresentation() {} }) },
  safeStorage: { isEncryptionAvailable: () => h.crypt, encryptString: (s: string) => { h.sealed++; return Buffer.from(`enc:${s}`); },
    decryptString: (b: Buffer) => { if (!`${b}`.startsWith('enc:')) throw new Error('Error while decrypting'); return `${b}`.slice(4); } } }));
vi.mock('../src/ai', () => ({ setup() {}, usage: {} }));
h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-state-test-'));
afterAll(() => fs.rmSync(h.dir, { recursive: true, force: true }));
beforeEach(() => { vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out'); }); // the second of tries at the start, here at once
afterEach(() => { vi.restoreAllMocks(); });

const at = (name: string) => path.join(h.dir, name), DAY = 86_400_000;
const plain = () => JSON.parse(fs.readFileSync(at('state.json'), 'utf8')), kept = () => JSON.parse(fs.readFileSync(at('texts.bin'), 'utf8').slice(4));
const logged = () => fs.readFileSync(at('soroka.log'), 'utf8').split('\n').filter(l => l.includes(' state: ')).map(l => l.slice(l.indexOf(' state: ') + 8));
// the app's start with these files in its folder; ready() once it is
async function start(files: { state?: object; texts?: object | string } = {}) {
  for (const f of fs.readdirSync(h.dir)) fs.rmSync(at(f), { recursive: true });
  Object.assign(h, { ready: false, crypt: true, sealed: 0 });
  fs.writeFileSync(at('soroka.log'), '');
  if (files.state) fs.writeFileSync(at('state.json'), JSON.stringify(files.state));
  if (files.texts) fs.writeFileSync(at('texts.bin'), typeof files.texts === 'string' ? files.texts : `enc:${JSON.stringify(files.texts)}`);
  vi.resetModules();
  return import('../src/base');
}
const ready = async () => { h.go(); await new Promise(r => setTimeout(r)); };
const card = (title: string, over = {}) => ({ chatId: 'c1', title, text: 'Глянь касу 3', status: 'pending', kind: 'incoming', at: Date.now(), ...over });
const call = (title: string, start = Date.now() - 1000) => ({ start, end: start + 1, title });
const TEXTS = { drafts: { 1: card('Олена Приклад') }, seen: { c1: '10:00|Глянь' }, asked: { c1: { title: 'Марко Тест', text: 'Де звіт?', at: 1 } },
  summaries: { c1: { text: 'Каса стоїть', count: 2, from: '', at: 1 } }, calls: [call('Планерка')], decisions: [{ id: 'x', chat: 'c1', title: 'Команда', text: 'Каса до 21', refs: [], at: 1 }], autoSend: [{ chatId: 'c1', title: 'Олена Приклад', project: 'x', until: 1, sent: [] }] };
const KEYS = Object.keys(TEXTS);

test('the first start after 0.37.0: the texts go from state.json into texts.bin, encrypted; the rest stays', async () => {
  const { state } = await start({ state: { nextDraft: 7, lastDir: 'C:/work', ...TEXTS } });
  await ready();
  expect(fs.readFileSync(at('texts.bin'), 'utf8')).toMatch(/^enc:/);
  expect(kept()).toEqual(TEXTS);
  expect([Object.keys(plain()).filter(k => KEYS.includes(k)), plain().nextDraft, plain().lastDir]).toEqual([[], 7, 'C:/work']);
  expect(fs.readFileSync(at('state.json'), 'utf8')).not.toMatch(/Олена|Марко|Каса|Планерка|Глянь/);
  expect(state).toMatchObject({ nextDraft: 7, ...TEXTS }); // in memory one object, as before
});
test('the next start reads them back; what changes is saved', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7 }, texts: TEXTS });
  expect(state.drafts).toEqual({});
  await ready();
  expect(state).toMatchObject({ nextDraft: 7, ...TEXTS });
  state.drafts['7'] = card('Марко Тест') as never; state.nextDraft = 8;
  saveState();
  expect([Object.keys(kept().drafts), plain().nextDraft, 'drafts' in plain()]).toEqual([['1', '7'], 8, false]);
});
test('back to 0.37.0 and forward again: what it kept in state.json joins the rest, as the newer', async () => {
  const { state } = await start({ texts: TEXTS, state: { nextDraft: 9, drafts: { 8: card('Марко Тест', { busy: true }) }, seen: { c1: '11:00|Так', c2: '09:00|Ні' }, calls: [call('Демо')], autoSend: [] } });
  await ready();
  expect([Object.keys(state.drafts), state.seen, state.calls.map(c => c.title), state.autoSend.length]).toEqual([['1', '8'], { c1: '11:00|Так', c2: '09:00|Ні' }, ['Планерка', 'Демо'], 1]);
  expect([Object.keys(kept().drafts), 'drafts' in plain(), 'busy' in state.drafts['8']!]).toEqual([['1', '8'], false, false]);
});
test('stopped between the two writes, the same is in both files: nothing twice', async () => {
  const { state } = await start({ texts: TEXTS, state: { nextDraft: 7, ...TEXTS } });
  await ready();
  expect([state.calls.length, state.autoSend.length, Object.keys(state.drafts)]).toEqual([1, 1, ['1']]);
});
test('nothing is saved before the texts are read: an early save would lose them', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7 }, texts: TEXTS });
  state.nextDraft = 8;
  saveState();
  expect([plain().nextDraft, kept()]).toEqual([7, TEXTS]);
});
test('the very first start leaves no state.json: one broken off before the guide is closed is the first again', async () => {
  const { firstRun } = await start();
  await ready();
  expect([firstRun, fs.existsSync(at('state.json')), fs.existsSync(at('texts.bin'))]).toEqual([true, false, false]);
});
test.each([['another computer or account', 'xyz'], ['a damaged file', 'enc:{"drafts":{"1":{"title":"Олена']])('not readable (%s): put aside, said in the log without a word of it', async (_, texts) => {
  const { state, saveState } = await start({ state: { nextDraft: 7 }, texts });
  await ready();
  expect([state.drafts, fs.readFileSync(at('texts.bad.bin'), 'utf8'), fs.existsSync(at('texts.bin'))]).toEqual([{}, texts, false]);
  expect(logged()).toEqual([expect.stringMatching(/^the kept texts not readable \(\w*Error\), put aside as texts\.bad\.bin$/)]);
  state.drafts['7'] = card('Марко Тест') as never;
  saveState();
  expect(Object.keys(kept().drafts)).toEqual(['7']);
});
// texts.bin does not read for the first `times` tries
function hold(code: string, times = Infinity) {
  const read = fs.readFileSync;
  return vi.spyOn(fs, 'readFileSync').mockImplementation(((f: string, ...a: never[]) => {
    if (f === at('texts.bin') && times-- > 0) throw Object.assign(new Error('busy'), { code });
    return read(f, ...a);
  }) as never);
}
test('a number is never given twice: a save cut between the two files, or state.json lost', async () => {
  const drafts = { 6: card('Ірина Зразок'), 7: card('Олена Приклад') };
  const cut = await start({ state: { nextDraft: 7 }, texts: { ...TEXTS, drafts } });
  await ready();
  expect(cut.state.nextDraft).toBe(8);
  const lost = await start({ texts: { ...TEXTS, drafts } });
  await ready();
  expect(lost.state.nextDraft).toBe(8);
});
test('held for a moment at the start: read in the same turn, before any other part asks for the cards', async () => {
  const { state } = await start({ state: { nextDraft: 7 }, texts: TEXTS });
  hold('EBUSY', 3);
  await ready();
  expect([Object.keys(state.drafts), logged().length]).toEqual([['1'], 1]);
});
test('held, and a card made meanwhile has a kept one\'s number: both stay, the one on screen keeps its number', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7 }, texts: { ...TEXTS, drafts: { 6: card('Ірина Зразок'), 7: card('Олена Приклад') } } });
  const busy = hold('EBUSY');
  await ready();
  state.drafts['7'] = card('Марко Тест') as never; state.nextDraft = 8;
  busy.mockRestore(); saveState();
  expect(Object.entries(state.drafts).map(([n, d]) => [n, d.title])).toEqual([['6', 'Ірина Зразок'], ['7', 'Марко Тест'], ['8', 'Олена Приклад']]);
  expect(state.nextDraft).toBe(9);
});
test('held at the first start after 0.37.0: state.json keeps the only copy of the texts', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7, ...TEXTS }, texts: { drafts: {} } });
  const busy = hold('EBUSY');
  await ready();
  state.nextDraft = 8; saveState();
  expect([plain().nextDraft, plain().drafts['1'].title]).toEqual([7, 'Олена Приклад']);
  busy.mockRestore(); saveState();
  expect([plain().nextDraft, 'drafts' in plain(), Object.keys(kept().drafts)]).toEqual([8, false, ['1']]);
});
test('held by another program at the start: the texts are not saved over it, the rest is, and a later save joins the two', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7 }, texts: { ...TEXTS, drafts: { 1: card('Олена Приклад', { busy: true }) } } }), before = fs.readFileSync(at('texts.bin'), 'utf8');
  const busy = hold('EIO');
  await ready();
  state.drafts['7'] = card('Марко Тест', { busy: true }) as never; state.nextDraft = 8; state.digestDay = '2026-12-26';
  saveState(); saveState();
  busy.mockRestore();
  expect([fs.readFileSync(at('texts.bin'), 'utf8') === before, plain().nextDraft, plain().digestDay, 'drafts' in plain(), logged()])
    .toEqual([true, 8, '2026-12-26', false, ['the kept texts do not read yet (EIO): the cards and summaries are not saved till they do']]);
  saveState();
  expect([Object.keys(state.drafts), Object.keys(kept().drafts), plain().nextDraft]).toEqual([['1', '7'], ['1', '7'], 8]);
  expect(Object.values(state.drafts).map(d => !!d.busy)).toEqual([false, true]); // this run's own is still being written
});
test('Windows cannot encrypt: the texts stay in memory, never plain', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7 } });
  h.crypt = false;
  await ready();
  state.drafts['7'] = card('Марко Тест') as never; state.nextDraft = 8;
  saveState(); saveState();
  expect([plain().nextDraft, 'drafts' in plain(), fs.existsSync(at('texts.bin'))]).toEqual([8, false, false]);
  expect(logged()).toEqual(['Windows cannot encrypt here: the cards and summaries last till the app stops']);
});
test('texts.bin is written only when its content changed', async () => {
  const { state, saveState } = await start({ state: { nextDraft: 7, ...TEXTS } });
  await ready();
  expect(h.sealed).toBe(1);
  state.quietUntil = 5; saveState(); saveState();
  expect([h.sealed, plain().quietUntil]).toEqual([1, 5]);
  state.drafts['1']!.status = 'sent'; saveState();
  expect([h.sealed, kept().drafts['1'].status]).toEqual([2, 'sent']);
});
test('the disk full at the move: state.json keeps the texts, the app starts', async () => {
  const { state } = await start({ state: { nextDraft: 7, ...TEXTS } }), write = fs.writeFileSync;
  vi.spyOn(fs, 'writeFileSync').mockImplementation(((f: string, ...a: [never]) => { if (String(f).startsWith(at('texts.bin'))) throw Object.assign(new Error('no space'), { code: 'ENOSPC' }); write(f, ...a); }) as never);
  await ready();
  expect([plain().drafts['1'].title, Object.keys(state.drafts), logged()]).toEqual(['Олена Приклад', ['1'], ['not saved at the start: no space']]);
});
test('what is old goes at the start: a run cut short, a card handled over a week ago, a call past 60 days, all but 300 chats', async () => {
  const old = Date.now() - 8 * DAY, seen = Object.fromEntries(Array.from({ length: 310 }, (_, i) => [`c${i}`, 'x']));
  const { state } = await start({ state: {}, texts: { ...TEXTS, seen, calls: [call('Давня', Date.now() - 61 * DAY), call('Планерка')],
    drafts: { 1: card('А', { busy: true }), 2: card('Б', { status: 'sent', at: old }), 3: card('В', { at: old }) } } });
  await ready();
  expect([Object.keys(state.drafts), 'busy' in state.drafts['1']!, state.calls.map(c => c.title), Object.keys(state.seen).length, 'c309' in state.seen]).toEqual([['1', '3'], false, ['Планерка'], 300, true]);
});
test('a run that failed leaves why in the log, without a name the user sees in it', async () => {
  const { logged: run } = await start(), named = Object.assign(new Error('«Олена Приклад» у списку «Не в ШІ»'), { plain: 'a chat on the list' });
  await expect(run('agent', () => { throw named; })()).rejects.toThrow('Олена');
  await expect(run('agent', () => { throw new Error('no agent'); })()).rejects.toThrow('no agent');
  expect(fs.readFileSync(at('soroka.log'), 'utf8').split('\n').map(l => l.slice(25))).toEqual(['agent: a chat on the list', 'agent: no agent', '']);
});

// A long upload with an agent's reply holds the queue up to two minutes: it gives way once the user waits for the page (2026-12-27)
test('the user\'s own turn in the queue: known as waiting until it comes', async () => {
  const { serial, serialForUser, userWaits } = await start();
  const seen: unknown[] = [];
  let free!: () => void;
  void serial(() => new Promise<void>(r => { free = r; }));
  const theirs = serialForUser(async () => { seen.push(userWaits()); throw new Error('no'); }), after = serial(async () => { seen.push('after'); });
  await Promise.resolve();
  seen.push(userWaits());
  free();
  await expect(theirs).rejects.toThrow('no');
  await after;
  expect([seen, userWaits()]).toEqual([[true, false, 'after'], false]);
});
