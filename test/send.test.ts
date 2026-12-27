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
  menu: boolean; dead: number; given: string[][]; cards: number; going: number; upload: (looks: number) => void; keep: boolean; pic: boolean; names: string[]; onEnter: () => void; onType: () => void }; // open: the chat in sight; byId: chats Teams opened by id // steal: once the box holds this text, the focus leaves it (a dialog); blind: input sent then

const el = (x: number, extra: object = {}) => ({ scrollIntoView() {}, getBoundingClientRect: () => ({ x, y: 0, width: 0, height: 0 }), ...extra });
const box = () => el(1000, { get innerText() { return page.box; }, focus() {}, querySelector: () => null, querySelectorAll: () => (page.pic ? [{ src: 'blob:x', getAttribute: () => null }] : []) });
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
const cards = () => { if (page.given.length) page.upload(++looked); return Array.from({ length: page.cards }, () => ({ click() { page.cards--; page.going = Math.min(page.going, page.cards); } })); };
const doc = {
  querySelector: (s: string) => (s === BOX ? box() : s === '#autocomplete-picker-list' ? (page.list.length ? {} : null) : s === UPLOAD ? (page.menu ? {} : null) : s === PICKER ? {}
    : s === CLOSE ? (page.cards ? {} : null) : s.includes('chiclet') ? (page.attached || (page.cards && s.includes(CLOSE)) ? {} : null)
    : s === '[data-tid="app-bar-wrapper"]' ? appBar() : s === '[id^="message-body-"]' ? {} : null),
  querySelectorAll: (s: string) => (s === SUGGESTION ? options() : s.startsWith(HEADER) ? [{ id: `chat-header-${page.open}` }] : s === BOX ? [box()] : s === PICKER ? [el(2000)]
    : s === CLOSE ? cards() : s === GOING ? Array(page.going).fill({}) : s.includes('data-t') ? page.names.map(n => ({ getAttribute: (a: string) => (a === 'data-tid' ? n : null) })) : []),
  get activeElement() { return { closest: (s: string) => (s === BOX && !page.lost ? box() : null) }; },
};
const typed = (text: string) => {
  page.box = page.selected ? text : page.box + text; page.selected = false;
  const code = /:([a-z]+)$/.exec(page.box)?.[1];
  page.list = code && EMOJI[code] ? [EMOJI[code]] : [];
};
async function command(method: string, p: any) {
  if (page.lost && method.startsWith('Input.') && method !== 'Input.dispatchMouseEvent') { if (p.type !== 'keyUp') page.blind.push(p.key ?? p.text); return; }
  if (method === 'Input.insertText') { typed(page.garble ? `${p.text}x` : p.text); if (page.steal && page.box === page.steal) page.lost = true; page.onType(); }
  else if (method === 'Input.dispatchKeyEvent' && p.type !== 'keyUp') {
    if (p.key === 'a' && p.modifiers & 2) page.selected = true;
    else if (p.key === 'Delete' && page.selected) { page.box = ''; page.selected = false; }
    else if (p.key === 'Backspace') page.box = page.box.slice(0, -1);
    else if (p.key === 'Escape') { page.list = []; page.menu = false; }
    else if (p.key === 'Enter' && !(p.modifiers & 8)) { if (!page.keep) { page.sent.push(page.box + ' 📎'.repeat(page.cards)); page.box = ''; page.cards = 0; } page.onEnter(); }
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
  menu: false, dead: 0, given: [], cards: 0, going: 0, upload: () => {}, keep: false, pic: false, names: [], onEnter: () => {}, onType: () => {} }; });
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
type Said = Error & { say?: string };
const taking = (files: typeof FILE, over: object = {}) => ({ attach: { files, same: async () => {}, stop: () => false, ...over } });
const FILE = [{ path: 'C:\\Звіти\\каса.log', size: 12, at: 0 }], TWO = [...FILE, { path: 'C:\\b.txt', size: 1, at: 0 }];
const fast = async <T>(p: Promise<T>) => { let over = false; const done = p.then(() => 'sent', (e: Error) => e).finally(() => { over = true; }); for (let i = 0; !over && i < 400; i++) await vi.advanceTimersByTimeAsync(500); return done; };
test('files: given to the input, the text typed once every one is uploaded, then sent', async () => {
  page.dead = 1; // right after the load a click on 📎 can go unheard
  const early: number[] = [];
  // the first one there well before the second has its card; the second's card a moment before its «in progress»
  page.upload = n => { page.cards = n < 5 ? 1 : 2; page.going = n === 1 || n === 6 ? 1 : 0; early.push(page.sent.length); if (n < 8 && page.box) early.push(-1); };
  vi.useFakeTimers();
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(TWO)))).toBe('sent');
  expect([page.given, page.sent, page.menu]).toEqual([[['C:\\Звіти\\каса.log', 'C:\\b.txt']], ['Ось лог 📎 📎'], false]);
  expect(early.length, 'looked again after the first «ready»').toBeGreaterThanOrEqual(8);
  expect(early, 'the box is empty while they upload').not.toContain(-1);
});
test('files with no text: sent, and told gone only once the cards are', async () => {
  vi.useFakeTimers();
  page.upload = () => { if (!page.sent.length) page.cards = 1; };
  expect(await fast(send({ id: 'c1', title: 'T' }, '', taking(FILE)))).toBe('sent');
  expect(page.sent).toEqual([' 📎']);
  page.sent.length = 0; page.keep = true; // the empty box says nothing of a message Teams did not take
  let given = false;
  page.upload = () => { if (!given) { page.cards = 1; given = true; } };
  expect(String(await fast(send({ id: 'c1', title: 'T' }, '', taking(FILE))))).toMatch(/did not take the message, not sent/);
  expect([page.sent, page.cards]).toEqual([[], 0]);
});
test('files not taken in time: nothing sent, the cards and the text out of the box, the user told why and the log how far it got', async () => {
  vi.useFakeTimers();
  let was = false;
  page.upload = () => { if (!was) { page.cards = 2; page.going = 1; was = true; } };
  page.names = ['file-chiclet-in-progress', 'file-chiclet-каса.log', 'Зарплати-file.xlsx', 'file-preview-Salary'];
  const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(TWO))) as unknown as Said;
  expect([page.sent, page.cards, page.box, e.say]).toEqual([[], 0, '', 'err.fileNotTaken']);
  expect(e.message).toMatch(/2 of 2.*1 uploading.*file-chiclet-in-progress.*3 more.*not sent/);
  expect(e.message, 'the log gets it: no file\'s name').not.toMatch(/каса|Зарпл|Salary/);
});
test('files, and Teams shows no 📎 menu: nothing sent, the text out of the box', async () => {
  vi.useFakeTimers();
  page.dead = 9;
  const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE))) as unknown as Said;
  expect([page.given, page.sent, page.box, e.say]).toEqual([[], [], '', 'err.fileNotTaken']);
});
test('files, and the user went to another chat meanwhile: not sent, what is in that chat\'s box is theirs; the next send takes out what it left', async () => {
  vi.useFakeTimers();
  page.upload = n => { page.cards = 1; page.going = 1; if (n === 2) { page.open = 'c2'; page.box = 'моє'; } };
  const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE))) as unknown as Said;
  expect([e.message, e.say, page.sent, page.box, page.cards]).toEqual(['chat switched before send, not sent', 'err.sendStopped', [], 'моє', 1]);
  page.open = 'c1'; page.box = ''; page.going = 0; page.names = ['file-chiclet-каса.log']; // back there: Soroka's own file still under the box
  let first = true;
  page.upload = () => { if (page.given.length === 2 && first) { page.cards = 1; first = false; } };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE)))).toBe('sent');
  expect([page.given.length, page.sent]).toEqual([2, ['Ось лог 📎']]);
});
test('what a send left is taken out only while it is exactly that: another file, or a word of the user\'s beside it, stays and stops the send', async () => {
  vi.useFakeTimers();
  for (const [names, text] of [[['file-chiclet-моє.docx'], ''], [['file-chiclet-каса.log'], 'моє']] as const) {
    page.upload = n => { page.cards = 1; page.going = 1; if (n === 2) page.open = 'c2'; };
    expect(String(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE))))).toContain('chat switched');
    page.open = 'c1'; page.box = text; page.going = 0; page.cards = 1; page.names = [...names]; page.upload = () => {};
    expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE)))).toMatchObject({ boxTaken: true });
    expect([page.cards, page.box, page.sent]).toEqual([1, text, []]);
    page.cards = 0; page.box = ''; page.names = [];
  }
});
test('a text left by a chat switch is taken out by the next send too, never the user\'s own', async () => {
  vi.useFakeTimers();
  page.onType = () => { if (page.box.endsWith('другий')) page.open = 'c2'; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Перший\nдругий'))).toMatchObject({ say: 'err.sendStopped' });
  page.onType = () => {};
  expect([page.box, page.sent]).toEqual(['Перший\nдругий', []]); // the stand-in has one box for all chats
  page.open = 'c1';
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Перший\nдругий'))).toBe('sent');
  expect(page.sent).toEqual(['Перший\nдругий']);
});
test('files, and the user writes, pastes a picture or attaches a file there meanwhile: theirs stays, nothing goes', async () => {
  vi.useFakeTimers();
  for (const [act, left] of [[() => { page.box = 'моє'; }, ['моє', 0]], [() => { page.pic = true; }, ['', 0]], [() => { page.cards = 2; }, ['', 2]]] as const) {
    page.box = ''; page.pic = false; page.cards = 0; page.given = [];
    page.upload = n => { if (n === 1) { page.cards = 1; page.going = 1; } if (n === 3) act(); };
    expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE)))).toMatchObject({ boxTaken: true });
    expect([[page.box, page.cards], page.sent]).toEqual([left, []]);
  }
});
test('files gone from under the box while they upload (the user pressed Enter there): said as not sure, not as not sent', async () => {
  vi.useFakeTimers();
  page.upload = n => { page.cards = n < 3 ? 1 : 0; page.going = n < 3 ? 1 : 0; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE)))).toMatchObject({ unsure: true, say: 'err.sentUnsure' });
  expect([page.box, page.sent]).toEqual(['', []]);
});
test('files changed by the time Teams would get them: not given; the user waits for the page: the upload gives way', async () => {
  vi.useFakeTimers();
  expect(String(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE, { same: async () => { throw new Error('changed'); } }))))).toContain('changed');
  expect([page.given, page.menu, page.box]).toEqual([[], false, '']);
  let wants = false;
  page.upload = n => { if (n === 1) { page.cards = 1; page.going = 1; } if (n === 3) wants = true; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE, { stop: () => wants })))).toMatchObject({ say: 'err.sendStopped' });
  expect([page.cards, page.box, page.sent]).toEqual([0, '', []]);
});
test('files, and the user goes to another chat at any step: never given to that chat, nothing sent there', async () => {
  vi.useFakeTimers();
  const go = async (over: object = {}) => { const e = await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE, over))); const was = [page.given.length, page.box, page.cards]; page.open = 'c1'; return [(e as unknown as Said).say, ...was, page.sent.length]; };
  expect(await go({ same: async () => { page.open = 'c2'; } }), 'with the 📎 menu open').toEqual(['err.sendStopped', 0, '', 0, 0]);
  page.upload = n => { if (n === 1) page.cards = 1; };
  page.onType = () => { page.open = 'c2'; page.box = 'моє'; };
  expect(await go(), 'as the text is typed').toEqual(['err.sendStopped', 1, 'моє', 1, 0]);
  page.onType = () => {}; page.box = ''; page.cards = 0;
  page.upload = () => { page.cards = 1; if (page.box) page.open = 'c2'; };
  expect(await go(), 'right before Enter').toEqual(['err.sendStopped', 2, 'Ось лог', 1, 0]);
});
test('files, and one of the user\'s own attached as the text is typed: nothing goes, theirs stays, the text is taken out', async () => {
  vi.useFakeTimers();
  page.upload = n => { if (n === 1) page.cards = 1; };
  page.onType = () => { page.cards = 2; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Ось лог', taking(FILE)))).toMatchObject({ boxTaken: true });
  expect([page.sent, page.cards, page.box]).toEqual([[], 2, '']);
});
// The user clicks a chat with a draft of their own right as the message goes: it was wiped, and «not sent» said (review 2026-12-27)
test('the chat switched right after Enter: the box of the other chat is left alone, and it is said as not sure', async () => {
  page.onEnter = () => { page.open = 'c2'; page.box = 'моя чернетка'; };
  await expect(send({ id: 'c1', title: 'T' }, 'ok')).rejects.toMatchObject({ unsure: true, say: 'err.sentUnsure' });
  expect([page.sent, page.box]).toEqual([['ok'], 'моя чернетка']);
});
test('a file of the user\'s own under the box stops any send', async () => {
  page.cards = 1;
  await expect(send({ id: 'c1', title: 'T' }, 'ok')).rejects.toThrow('the compose box has a picture or a file, not sent');
  expect([page.sent, page.cards]).toEqual([[], 1]);
});
