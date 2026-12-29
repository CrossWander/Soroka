// teamsSend.send against a stand-in of Teams' compose box: the page's scripts run here on a small fake document, the keys and
// clicks Soroka sends through the debugger change it as Teams would (only what send needs: the box, the emoji suggestions, the
// chat header). Two failures seen live: the suggestion list gone before the click (2026-12-03), and a send cut short after
// "Improve my text" cleared the box, which left the user's text wiped.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { attach, BOX } from '../src/teams';
import { send, react, sendGif } from '../src/teamsSend';

const SUGGESTION = '#autocomplete-picker-list [role="option"]', HEADER = '[id^="chat-header-"]';
const EMOJI: Record<string, string> = { robot: 'smilerobot', smile: 'smile' };
let page: { box: string; selected: boolean; list: string[]; vanishAt: number; looks: number; garble: boolean; attached: string; sent: string[];
  steal: string; lost: boolean; blind: string[]; open: string; byId: string[]; onEnter: () => void; onType: () => void }; // open: the chat in sight; byId: chats Teams opened by id // steal: once the box holds this text, the focus leaves it (a dialog); blind: input sent then

const el = (x: number, extra: object = {}) => ({ scrollIntoView() {}, closest: () => null, getBoundingClientRect: () => ({ x, y: 0, width: 0, height: 0 }), ...extra });
const box = () => el(1000, { get innerText() { return page.box; }, focus() {}, querySelector: () => null, querySelectorAll: () => [] });
const options = () => {
  if (page.vanishAt && ++page.looks >= page.vanishAt) page.list = []; // gone from that look on (Soroka looks, finds, then clicks)
  return page.list.map((id, i) => el(i, { querySelector: () => ({ getAttribute: () => `https://x/emoticons/${id}/default/20_f.png` }) }));
};
// Teams' React context on its app bar, as openAt reaches it: chatById opens any chat, drawn in the list or not
const appBar = () => ({ __reactFiber$x: { memoizedProps: { value: { entityCommanding: { chat: { chatById: (id: string) => { page.byId.push(id); page.open = id; } } } } }, return: null } });
const doc = {
  getElementById: () => null,
  querySelector: (s: string) => (s === BOX ? box() : s === '#autocomplete-picker-list' ? (page.list.length ? {} : null) : s.includes('chiclet') ? (page.attached && s.includes(page.attached) ? {} : null)
    : s === '[data-tid="app-bar-wrapper"]' ? appBar() : s === '[id^="message-body-"]' ? {} : null),
  querySelectorAll: (s: string) => (s === SUGGESTION ? options() : s.startsWith(HEADER) ? [{ id: `chat-header-${page.open}` }] : s === BOX ? [box()] : []),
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
    else if (p.key === 'Escape') page.list = [];
    else if (p.key === 'Enter' && !(p.modifiers & 8)) { page.sent.push(page.box); page.box = ''; page.onEnter(); }
    else if (p.key === 'Enter') page.box += '\n';
    else if (p.text) typed(p.text);
  } else if (method === 'Input.dispatchMouseEvent' && p.type === 'mouseReleased' && p.x < 1000) {
    page.box = page.box.replace(/:[a-z]+$/, ''); page.list = []; // Teams puts its picture in, which the box's text leaves out
  }
}
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: command } } as never);
Object.assign(globalThis, { document: doc });
beforeEach(() => { page = { box: '', selected: false, list: [], vanishAt: 0, looks: 0, garble: false, attached: '', sent: [], steal: '', lost: false, blind: [], open: 'c1', byId: [], onEnter: () => {}, onType: () => {} }; });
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
  page.box = 'my draft'; page.attached = 'chiclet';
  await expect(send({ id: 'c1', title: 'T' }, 'Better text', { replace: 'my draft' })).rejects.toThrow('the compose box has a picture or a file, not sent');
  expect([page.box, page.sent]).toEqual(['my draft', []]);
});

test('the message to quote not drawn in the chat: said for the user in words of its own, nothing typed', async () => {
  await expect(send({ id: 'c1', title: 'T' }, 'Готово', { quote: '1766000000000' })).rejects.toMatchObject({ status: 404, say: 'err.quoteNotTaken' });
  expect([page.box, page.sent]).toEqual(['', []]);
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

const fast = async <T>(p: Promise<T>) => { let over = false; const done = p.then(() => 'sent', (e: Error) => e).finally(() => { over = true; }); for (let i = 0; !over && i < 400; i++) await vi.advanceTimersByTimeAsync(500); return done; };
test('a text left by a chat switch is taken out by the next send, never the user\'s own', async () => {
  vi.useFakeTimers();
  page.onType = () => { if (page.box.endsWith('другий')) page.open = 'c2'; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Перший\nдругий'))).toMatchObject({ say: 'err.sendStopped' });
  page.onType = () => {};
  expect([page.box, page.sent]).toEqual(['Перший\nдругий', []]); // the stand-in has one box for all chats
  page.open = 'c1';
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Перший\nдругий'))).toBe('sent');
  expect(page.sent).toEqual(['Перший\nдругий']);
  page.onType = () => { page.open = 'c2'; page.box = 'моє'; };
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Так'))).toMatchObject({ say: 'err.sendStopped' });
  expect(page.box, 'the other chat\'s').toBe('моє');
  page.onType = () => {}; page.open = 'c1'; page.box = 'Так, але';
  expect(await fast(send({ id: 'c1', title: 'T' }, 'Так'))).toMatchObject({ boxTaken: true });
  expect([page.box, page.sent.length]).toEqual(['Так, але', 1]);
});
// The user clicks a chat with a draft of their own right as the message goes: it was wiped, and «not sent» said (review 2026-12-27)
test('the chat switched right after Enter: the box of the other chat is left alone, and it is said as not sure', async () => {
  page.onEnter = () => { page.open = 'c2'; page.box = 'моя чернетка'; };
  await expect(send({ id: 'c1', title: 'T' }, 'ok')).rejects.toMatchObject({ unsure: true, say: 'err.sentUnsure' });
  expect([page.sent, page.box]).toEqual([['ok'], 'моя чернетка']);
});
// The preview card a file gets under the box (seen 2026-12-27) has none of the marks looked for before: it would go along
test('a file of the user\'s own under the box, by any of its marks, stops any send', async () => {
  for (const mark of ['chiclet', 'attachment', 'file-preview-root', 'rich-file-preview-button', 'file-chiclet-close']) {
    page.attached = mark;
    await expect(send({ id: 'c1', title: 'T' }, 'ok'), mark).rejects.toThrow('the compose box has a picture or a file, not sent');
  }
  expect(page.sent).toEqual([]);
});
