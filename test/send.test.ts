// teamsSend.send against a stand-in of Teams' compose box: the page's scripts run here on a small fake document, the keys and
// clicks Soroka sends through the debugger change it as Teams would (only what send needs: the box, the emoji suggestions, the
// chat header). Two failures seen live: the suggestion list gone before the click (2026-12-03), and a send cut short after
// "Improve my text" cleared the box, which left the user's text wiped.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { attach, BOX } from '../src/teams';
import { send, react, sendGif } from '../src/teamsSend';

const SUGGESTION = '#autocomplete-picker-list [role="option"]', HEADER = '[id^="chat-header-"]';
const EMOJI: Record<string, string> = { robot: 'smilerobot', smile: 'smile' };
let page: { box: string; selected: boolean; list: string[]; vanishAt: number; looks: number; garble: boolean; attached: boolean; sent: string[];
  steal: string; lost: boolean; blind: string[]; open: string; byId: string[];
  menu: boolean; dead: number; given: string[][]; cards: number; going: number; upload: (looks: number) => void; keep: boolean }; // open: the chat in sight; byId: chats Teams opened by id // steal: once the box holds this text, the focus leaves it (a dialog); blind: input sent then

const el = (x: number, extra: object = {}) => ({ scrollIntoView() {}, getBoundingClientRect: () => ({ x, y: 0, width: 0, height: 0 }), ...extra });
const box = () => el(1000, { get innerText() { return page.box; }, focus() {}, querySelector: () => null, querySelectorAll: () => [] });
const options = () => {
  if (page.vanishAt && ++page.looks >= page.vanishAt) page.list = []; // gone from that look on (Soroka looks, finds, then clicks)
  return page.list.map((id, i) => el(i, { querySelector: () => ({ getAttribute: () => `https://x/emoticons/${id}/default/20_f.png` }) }));
};
// Teams' React context on its app bar, as openAt reaches it: chatById opens any chat, drawn in the list or not
const appBar = () => ({ __reactFiber$x: { memoizedProps: { value: { entityCommanding: { chat: { chatById: (id: string) => { page.byId.push(id); page.open = id; } } } } }, return: null } });
// Teams' 📎: a button that opens a menu with the file input; each file given to it is a card under the box, with a ✕, «in progress»
// while it uploads (its code, 2026-12-27). dead: clicks the button leaves unheard; upload: what Teams does by each look at the cards
const PICKER = '[data-tid$="MessageCommands-FilePicker"]', UPLOAD = '[data-tid="file-upload-from-pc"] input[type="file"]';
const CLOSE = '[data-tid="file-chiclet-close"]', GOING = '[data-tid="file-chiclet-in-progress"]';
let looked = 0;
const cards = () => { page.upload(++looked); return Array.from({ length: page.cards }, () => ({ click() { page.cards--; page.going = Math.min(page.going, page.cards); } })); };
const doc = {
  querySelector: (s: string) => (s === BOX ? box() : s === '#autocomplete-picker-list' ? (page.list.length ? {} : null) : s === UPLOAD ? (page.menu ? {} : null) : s === PICKER ? {}
    : s === CLOSE ? (page.cards ? {} : null) : s.includes('chiclet') ? (page.attached || (page.cards && s.includes(CLOSE)) ? {} : null)
    : s === '[data-tid="app-bar-wrapper"]' ? appBar() : s === '[id^="message-body-"]' ? {} : null),
  querySelectorAll: (s: string) => (s === SUGGESTION ? options() : s.startsWith(HEADER) ? [{ id: `chat-header-${page.open}` }] : s === BOX ? [box()] : s === PICKER ? [el(2000)]
    : s === CLOSE ? cards() : s === GOING ? Array(page.going).fill({}) : []),
  get activeElement() { return { closest: (s: string) => (s === BOX && !page.lost ? box() : null) }; },
};
const typed = (text: string) => {
  page.box = page.selected ? text : page.box + text; page.selected = false;
  const code = /:([a-z]+)$/.exec(page.box)?.[1];
  page.list = code && EMOJI[code] ? [EMOJI[code]] : [];
};
async function command(method: string, p: any) {
  if (page.lost && method.startsWith('Input.') && method !== 'Input.dispatchMouseEvent') { if (p.type !== 'keyUp') page.blind.push(p.key ?? p.text); return; }
  if (method === 'Input.insertText') { typed(page.garble ? `${p.text}x` : p.text); if (page.steal && page.box === page.steal) page.lost = true; }
  else if (method === 'Input.dispatchKeyEvent' && p.type !== 'keyUp') {
    if (p.key === 'a' && p.modifiers & 2) page.selected = true;
    else if (p.key === 'Delete' && page.selected) { page.box = ''; page.selected = false; }
    else if (p.key === 'Backspace') page.box = page.box.slice(0, -1);
    else if (p.key === 'Escape') { page.list = []; page.menu = false; }
    else if (p.key === 'Enter' && !(p.modifiers & 8)) { if (!page.keep) { page.sent.push(page.box + ' 📎'.repeat(page.cards)); page.box = ''; page.cards = 0; } }
    else if (p.key === 'Enter') page.box += '\n';
    else if (p.text) typed(p.text);
  } else if (method === 'Runtime.evaluate') return { result: { objectId: p.expression.includes('file-upload-from-pc') && page.menu ? 'input' : undefined } };
  else if (method === 'DOM.setFileInputFiles') { expect(p.objectId).toBe('input'); page.given.push(p.files); looked = 0; }
  else if (method === 'Input.dispatchMouseEvent' && p.type === 'mouseReleased' && p.x === 2000) { if (page.dead) page.dead--; else page.menu = !page.menu; }
  else if (method === 'Input.dispatchMouseEvent' && p.type === 'mouseReleased' && p.x < 1000) {
    page.box = page.box.replace(/:[a-z]+$/, ''); page.list = []; // Teams puts its picture in, which the box's text leaves out
  }
}
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: command } } as never);
Object.assign(globalThis, { document: doc });
beforeEach(() => { page = { box: '', selected: false, list: [], vanishAt: 0, looks: 0, garble: false, attached: false, sent: [], steal: '', lost: false, blind: [], open: 'c1', byId: [],
  menu: false, dead: 0, given: [], cards: 0, going: 0, upload: () => {}, keep: false }; });
afterEach(() => { vi.useRealTimers(); });

test('the emoji list gone before the click: the emoji goes in plain and the message is sent', async () => {
  page.box = 'my draft'; page.vanishAt = 2;
  await send({ id: 'c1', title: 'T' }, 'Готово 🤖', { replace: 'my draft' });
  expect(page.sent).toEqual(['Готово 🤖']);
});

test('a send cut short after "Improve my text" cleared the box puts the user\'s text back', async () => {
  page.box = 'my draft'; page.garble = true; // the box does not hold the text as typed
  await expect(send({ id: 'c1', title: 'T' }, 'Better text', { replace: 'my draft' })).rejects.toThrow(/not sent/);
  expect([page.sent, page.box.replace(/x$/, '')]).toEqual([[], 'my draft']);
});

test('a refusal says which check stopped it, and the box is never touched', async () => {
  page.box = 'something else';
  await expect(send({ id: 'c1', title: 'T' }, 'Better text', { replace: 'my draft' })).rejects.toThrow('the text in the compose box has changed, not sent');
  page.box = 'my draft'; page.attached = true;
  await expect(send({ id: 'c1', title: 'T' }, 'Better text', { replace: 'my draft' })).rejects.toThrow('the compose box has a picture or a file, not sent');
  expect([page.box, page.sent]).toEqual(['my draft', []]);
});

test('the emoji list gone just before the click: the emoji goes in plain too', async () => {
  page.box = 'my draft'; page.vanishAt = 3; // seen by the wait and the index, gone for the click's own look
  await send({ id: 'c1', title: 'T' }, 'Готово 🤖', { replace: 'my draft' });
  expect(page.sent).toEqual(['Готово 🤖']);
});

// The focus taken from the box (a dialog of Teams) after the text went in: nothing is typed or pressed elsewhere
test("with the compose box's focus gone, nothing is typed anywhere else", async () => {
  page.box = 'my draft'; page.steal = 'Better text';
  await expect(send({ id: 'c1', title: 'T' }, 'Better text', { replace: 'my draft' })).rejects.toThrow('compose box lost the focus');
  expect(page.blind).toEqual([]);
});

test('a chat not drawn in the list (the self-chat «(вы)», an old one): opened by id as Teams\' notifications open it, then sent', async () => {
  await send({ id: '48:notes', title: 'Я (вы)' }, '📝 нотатка'); // found live 2026-12-13: «not found: [role="treeitem"]…|48:notes»
  expect([page.byId, page.sent]).toEqual([['48:notes'], ['📝 нотатка']]);
});

// A snoozed card back after 25 other chats moved, or a GIF to the self-chat: the reaction and the GIF open the chat as sending
// does (2026-12-16; they clicked the list: «not found: [role="treeitem"]…»). Here past the opening they stop at the next check.
test('a reaction and a GIF to a chat not drawn in the list: opened by id too', async () => {
  await expect(react({ id: '48:notes', title: 'Я (вы)' }, 'yes', 0)).rejects.toThrow('no message from the other side');
  page.open = 'c1'; page.box = 'my draft';
  await expect(sendGif({ id: '19:old', title: 'Старий' }, 'cat')).rejects.toThrow('the compose box has your unsent text');
  expect(page.byId).toEqual(['48:notes', '19:old']);
});

test('the chat in sight already: not opened again', async () => {
  await send({ id: 'c1', title: 'T' }, 'ok');
  expect([page.byId, page.sent]).toEqual([[], ['ok']]);
});

// A file with an agent's reply (2026-12-27): given to Teams' own input, sent once its card says it is there
const FILE = [{ path: 'C:\\Звіти\\каса.log', size: 12, at: 0 }], TWO = [...FILE, { path: 'C:\\b.txt', size: 1, at: 0 }];
const fast = async <T>(p: Promise<T>) => { const done = p.then(() => 'sent', (e: Error) => e); for (let i = 0; i < 400; i++) await vi.advanceTimersByTimeAsync(500); return done; };
test('files: the text typed, the files given to the input, sent only once every one is uploaded', async () => {
  page.dead = 1; // right after the load a click on 📎 can go unheard
  const early: number[] = [];
  // the first one there well before the second has its card
  page.upload = n => { page.cards = n < 5 ? 1 : 2; page.going = n === 1 || n === 5 ? 1 : 0; early.push(page.sent.length); };
  vi.useFakeTimers();
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', { files: TWO }))).toBe('sent');
  expect([page.given, page.sent, page.menu]).toEqual([[['C:\\Звіти\\каса.log', 'C:\\b.txt']], ['Ось лог 📎 📎'], false]);
  expect(early.length, 'looked again after the first «ready»').toBeGreaterThanOrEqual(7);
});
test('files with no text: sent, and told gone only once the cards are', async () => {
  page.upload = () => { if (!page.sent.length) page.cards = 1; };
  await send({ id: 'c1', title: 'T' }, '', { files: FILE });
  expect(page.sent).toEqual([' 📎']);
  vi.useFakeTimers();
  page.sent.length = 0; page.keep = true; // the empty box says nothing of a message Teams did not take
  let given = false;
  page.upload = () => { if (!given) { page.cards = 1; given = true; } };
  expect(String(await fast(send({ id: 'c1', title: 'T' }, '', { files: FILE })))).toMatch(/did not take the message, not sent/);
  expect([page.sent, page.cards]).toEqual([[], 0]);
});
test('files not taken in time: nothing sent, the cards and the text out of the box, the user told why and the log how far it got', async () => {
  vi.useFakeTimers();
  let was = false;
  page.upload = () => { if (!was) { page.cards = 2; page.going = 1; was = true; } };
  const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', { files: TWO })) as unknown as Error & { fileNotTaken?: boolean };
  expect([page.sent, page.cards, page.box, e.fileNotTaken]).toEqual([[], 0, '', true]);
  expect(e.message).toMatch(/2 of 2.*1 uploading.*not sent/);
  expect(e.message).not.toMatch(/каса|b\.txt/);
});
test('files, and Teams shows no 📎 menu: nothing sent, the text out of the box', async () => {
  vi.useFakeTimers();
  page.dead = 9;
  const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', { files: FILE })) as unknown as Error & { fileNotTaken?: boolean };
  expect([page.given, page.sent, page.box, e.fileNotTaken]).toEqual([[], [], '', true]);
});
test('files, and the user went to another chat meanwhile: not sent, and what is in that chat\'s box is theirs', async () => {
  page.upload = n => { page.cards = 1; page.going = 1; if (n === 2) { page.open = 'c2'; page.box = 'моє'; } };
  await expect(send({ id: 'c1', title: 'T' }, 'Ось лог', { files: FILE })).rejects.toThrow('chat switched before send');
  expect([page.sent, page.box, page.cards]).toEqual([[], 'моє', 1]);
});
test('a file of the user\'s own under the box stops any send', async () => {
  page.cards = 1;
  await expect(send({ id: 'c1', title: 'T' }, 'ok')).rejects.toThrow('the compose box has a picture or a file, not sent');
  expect([page.sent, page.cards]).toEqual([[], 1]);
});
