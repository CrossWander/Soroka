// What writes into the chats in Teams' page: typing (with Teams' own emoji), the compose box, reactions, sending, GIFs.
import { run, cdp, click, press, CTRL, SHIFT, waitFor, exists, openChat, openAt, openPost, isOpen, lastMessages, selfChat, plain, isShown, fail, sleep, BOX, type ChatRef } from './teams';

const insertText = (text: string) => cdp('Input.insertText', { text });
const typeChar = async (ch: string) => {
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
};

// Unicode emoji show up as plain font glyphs in Teams. Its own emoji come from the suggestion list that ":code" opens:
// [code to type, emoji id in the suggestion's image path]. Other emoji go in as Unicode.
export const TEAMS_EMOJI: Record<string, [string, string]> = {
  '🤖': ['robot', 'smilerobot'], '😄': ['laugh', 'laugh'], '😆': ['laugh', 'laugh'], '😂': ['laugh', 'cwl'],
  '🤣': ['rofl', 'rofl'], '🙂': ['smile', 'smile'], '😊': ['smile', 'smileeyes'], '🤔': ['think', 'think'],
};
const EMOJI_RE = /(\p{Extended_Pictographic}️?)/u;
const SUGGESTION = '#autocomplete-picker-list [role="option"]';
const suggestionIndex = (id: string): Promise<number> => run(({ sel, id }) =>
  [...document.querySelectorAll(sel)].findIndex(o => (o.querySelector('img')?.getAttribute('src') || '').includes(`/emoticons/${id}/`)), { sel: SUGGESTION, id });
async function typeLine(line: string) {
  for (const part of line.split(EMOJI_RE).filter(Boolean)) {
    const emoji = TEAMS_EMOJI[part];
    if (!emoji) { await insertText(part); continue; }
    const [code, id] = emoji;
    for (const ch of `:${code}`) await typeChar(ch);
    const offered = await waitFor(([s, id]) => [...document.querySelectorAll(s)].some(o => (o.querySelector('img')?.getAttribute('src') || '').includes(`/emoticons/${id}/`)), [SUGGESTION, id], 6000);
    // the list can close between that look and the pick (seen 2026-12-03), at the index or at the click: then as when it
    // never came. A click, never Enter: Enter without the list would send a half-typed message.
    const at = offered ? await suggestionIndex(id) : -1;
    const picked = at >= 0 && await click(SUGGESTION, at).then(() => true, (e: { status?: number }) => { if (e.status === 404) return false; throw e; });
    if (!picked) {
      for (let i = 0; i <= code.length; i++) await press('Backspace'); // Teams no longer offers its picture: the plain emoji instead
      await insertText(part);
      continue;
    }
    // the list stays ~0.9 s after the click, and while it is there Teams drops an Enter: the message would not go
    await waitFor(s => !document.querySelector(s), '#autocomplete-picker-list', 3000);
    await run(b => (document.querySelector(b) as HTMLElement | null)?.focus(), BOX);
  }
}

const focusBox = () => run(b => (document.querySelector(b) as HTMLElement | null)?.focus(), BOX);
const boxFocused = (): Promise<boolean> => run(b => !!document.activeElement?.closest(b), BOX);
// Keys go out only while the compose box has the focus: Delete or Enter on a focused message could act on that message.
async function ensureBoxFocus() {
  if (await boxFocused()) return true;
  await focusBox();
  return boxFocused();
}
// Leaves nothing half-typed in the user's chat when sending is aborted. false: the box has no focus, nothing was pressed.
const clearBox = async () => { if (!(await ensureBoxFocus())) return false; await press('a', CTRL); await press('Delete'); return true; };
// What the user has typed but not sent in the open chat ("Improve my text" reads it), without a quoted message's card.
export const boxText = (): Promise<string> => run(b => {
  const box = document.querySelector(b) as HTMLElement | null;
  return (box?.innerText ?? '').replace((box?.querySelector('card') as HTMLElement | null)?.innerText || '\0', '');
}, BOX);
const boxQuote = () => exists(`${BOX} card`, 0); // "Reply with quote" puts the quoted message in the box as a card
// A picture (or an emoji: Teams draws them as pictures too) in the box, or a file attached under it: the user's, not to go along.
// emojiOk: the box's text gives way to a new one (send's replace), and its emoji with it.
const boxHasFiles = (emojiOk = false): Promise<boolean> => run(([b, files, emojiOk]) => [...document.querySelector(b)?.querySelectorAll('img') ?? []]
  .some(i => !emojiOk || !(/\/emoticons\//.test(i.src) || /Emoji/i.test(i.getAttribute('itemtype') || ''))) || !!document.querySelector(files), [BOX, ATTACHED, emojiOk]);
// ponytail: by the names in Teams' bundle, and the preview card a file gets there (seen live 2026-12-27, its ✕ is no "file-chiclet-close")
const ATTACHED = '[data-tid="chat-pane-compose-message-footer"] :is([data-tid*="chiclet" i], [data-tid*="attachment" i], [data-tid="file-preview-root"], [data-testid="rich-file-preview-button"]), [data-tid="file-chiclet-close"]';

const switched = () => Object.assign(fail(409, 'chat switched before send, not sent'), { say: 'err.sendStopped' });
const noQuote = (e: Error) => Object.assign(e, { say: 'err.quoteNotTaken' });
const notSure = (why: string) => Object.assign(fail(502, `${why}, not confirmed`), { unsure: true, say: 'err.sentUnsure' });
// The text a send cut short by a chat switch left in its chat's box, by the chat: the next send there takes it out, while it is exactly
// that. Else it is the user's now.
const left = new Map<string, string>();
async function takeLeft(id: string) {
  const text = left.get(id);
  left.delete(id);
  if (text && plain(await boxText()) === plain(text) && !(await boxQuote()) && !(await boxHasFiles())) await clearBox();
}

// ---------- a message's hover bar: reactions and quoted replies ----------
// The other side's latest message in the open chat: the one a toast announced, or a newer one.
const theirLast = async () => (await lastMessages(30)).reverse().find(m => !m.mine);
// Rests the mouse on a message, so Teams shows its hover bar, and clicks a button of that bar. keepOn: a toggle (a quick
// reaction) already on is left alone — a click would take the user's reaction off.
// "On": aria-pressed, Teams' isCurrentReaction on its quick reactions (its code, 2026-12-17); aria-checked as Fluent's toggles.
// The button is pressed where it is: centring it scrolled the message from under the mouse and the bar went with the press
// (2026-12-17: a toast's 👍 went nowhere, unseen).
const pressed = (s: string) => { const b = document.querySelector(s); return b?.getAttribute('aria-pressed') === 'true' || b?.getAttribute('aria-checked') === 'true'; };
async function hoverBar(mid: string, sel: string, keepOn = false): Promise<'on already' | 'clicked'> {
  for (let attempt = 1; ; attempt++) {
    const at = await run(id => {
      const e = document.getElementById(`message-body-${id}`);
      if (!e) return null;
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 16) };
    }, mid);
    if (!at) throw fail(404, 'message not found in the chat');
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }); // the bar shows on entering the message
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    if (await exists(sel, 3000)) {
      if (keepOn && await run(pressed, sel)) return 'on already';
      await click(sel, 0, undefined, undefined, false);
      return 'clicked';
    }
    if (attempt === 3) throw fail(502, 'Teams did not show the message actions');
  }
}
// A reaction on the other side's latest message: Teams' own quick one from the hover bar when it has it, else from the full
// picker (tab: the picker's category with that reaction).
// emoticon id → the hover bar's message-actions-<name>. Teams' quick 👍 "Like" is the emoticon "yes"; the picker's "like"
// ("Мне нравится") is another thumb, the one that went out instead.
const QUICK: Record<string, string> = { yes: 'like', heart: 'heart', laugh: 'laugh', surprised: 'surprised' };
// A chat not in sight opens by its id, as in send (2026-12-16: a snoozed card's chat had left the ~25 drawn); its messages
// are waited for there, as openChat waits for them.
export async function react(c: ChatRef, emoticon: string, tab: number) {
  if (!(await isOpen(c))) { await openAt(c); await exists('[id^="message-body-"]'); }
  const m = await theirLast();
  if (!m) throw fail(404, 'no message from the other side in this chat');
  if (QUICK[emoticon]) { // read back on: the bar gone with the press is shown again; still off, pressed once more, then said
    const sel = `[data-tid="message-actions-${QUICK[emoticon]}"]`, first = await hoverBar(m.id, sel, true);
    if (first === 'on already') return { chat: c.title, reaction: emoticon, how: first };
    const on = await waitFor(pressed, sel, 2000) || await hoverBar(m.id, sel, true) === 'on already' || await waitFor(pressed, sel, 2000);
    if (!on) throw fail(502, 'Teams did not take the reaction');
    return { chat: c.title, reaction: emoticon, how: 'taken' };
  }
  await hoverBar(m.id, '[data-tid="expanded-reactions-picker-entry"]');
  const button = `[data-tid="emoticon-button-${emoticon}"]`;
  if (!(await exists('[data-tid^="emoji-categories-tab-"]', 5000))) throw fail(502, 'the reactions picker did not open');
  if (!(await exists(button, 300))) await click(`[data-tid="emoji-categories-tab-${tab}"]`); // a category shows its reactions once opened
  if (!(await exists(button, 5000))) { await press('Escape'); throw fail(404, `Teams has no reaction "${emoticon}" now`); }
  await click(button);
  return { chat: c.title, reaction: emoticon };
}

// The user's unsent text in the compose box is never sent along or wiped: with `replace` (that text, as "Improve my text"
// read it) it gives way to the new one, otherwise sending stops. quote: as "Reply with quote" to the message with this id, or to the other side's
// latest, when it is the one the card shows (shown): a newer one the user has not seen is not quoted.
// A chat not in sight opens by its id, as Teams' notifications open one (openAt): the list draws ~25 chats, and the self-chat
// or an older chat is not among them (an agent's note, 2026-12-13); without Teams' inner API, the list as before.
export async function send(c: ChatRef, text: string, { replace, quote }: { replace?: string; quote?: Quoted } = {}) {
  if (!(await isOpen(c))) await openAt(c);
  await boxFree(replace, c.id);
  if (!replace) return typeAndSend(c, text, quote);
  await clearBox();
  try { return await typeAndSend(c, text, quote); } catch (e) {
    // the text it was to replace goes back in the box, in this chat only (seen 2026-12-03: wiped, and every retry refused)
    if (await isOpen(c).catch(() => false)) await putBack(replace).catch(() => {});
    throw e;
  }
}
// The compose box in sight clicked and checked: the user's unsent text (or, with `replace`, a text other than it), a quote or a
// file there stops it. Which check stops it goes to the log (never the text): a picture or a file would go along.
async function boxFree(replace?: string, id = '') {
  await click(BOX);
  if (!replace) await takeLeft(id);
  const had = plain(await boxText());
  const taken = had !== plain(replace ?? '') ? (replace ? 'the text in the compose box has changed' : 'the compose box has your unsent text')
    : !replace && await boxQuote() ? 'the compose box has a quote' : await boxHasFiles(!!replace) ? 'the compose box has a picture or a file' : '';
  if (taken) throw Object.assign(fail(409, `${taken}, not sent`), { boxTaken: !replace });
}
// A reply into a channel post's thread (a card for a post, «Взяв у роботу»: channelPost.ts): the thread opened by Teams' own
// command, its reply box checked as a chat's, typed and sent while the post is still the one in sight; its view closed after.
export async function replyInThread(p: { conv: string; mid: string; title: string }, text: string) {
  if (!(await openPost(p.conv, p.mid))) throw fail(502, 'Teams did not open the post, not sent');
  const here = () => run(mid => !!document.querySelector(`[data-mid="${mid}"]`), p.mid).catch(() => false);
  if (!(await waitFor(([mid, box]) => !!document.querySelector(`[data-mid="${mid}"]`) && !!document.querySelector(box), [p.mid, BOX], 10_000)))
    throw fail(502, 'no reply box in the post\'s thread, not sent');
  try {
    // the thread's own reply box, certain: one in sight, in the thread's view (its close button). Two would mean the channel's
    // box too, where a reply goes out as a new post (2026-12-17: sending into channels turned on before a test there)
    const seen = await run(box => ({ boxes: [...document.querySelectorAll(box)].filter(e => e.getClientRects().length).length,
      view: !!document.querySelector('[data-tid="close-l2-view-button"]') }), BOX) as { boxes: number; view: boolean };
    if (seen.boxes !== 1 || !seen.view) throw fail(502, `the thread's reply box not certain (boxes ${seen.boxes}, thread view ${seen.view}), not sent`);
    await boxFree();
    return await typeAndSend({ id: p.conv, title: p.title }, text, undefined, here);
  } finally {
    await run(() => (document.querySelector('[data-tid="close-l2-view-button"]') as HTMLElement | null)?.click()).catch(() => {});
  }
}
// the user's text as "Improve my text" read it, typed back plain, line by line (a new line is Shift+Enter, never Enter)
async function putBack(text: string) {
  if (!(await clearBox())) return; // the focus elsewhere (a dialog of Teams): the keys would land there
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) { if (i) await press('Enter', SHIFT); if (lines[i]) await insertText(lines[i]); }
}
type Quoted = string | { shown: string };
async function typeAndSend(c: ChatRef, text: string, quote?: Quoted, at = () => isOpen(c)) {
  const here = () => at().catch(() => false);
  // Soroka's own out of the box, in this chat only: another chat's is the user's
  const wipe = async () => { if (await here()) await clearBox(); };
  if (quote) {
    const last = typeof quote === 'string' ? undefined : await theirLast(), mid = typeof quote === 'string' ? quote : last && isShown(quote.shown, last.text) ? last.id : '';
    if (!mid) throw noQuote(fail(404, last ? 'a newer message than the card shows, not sent' : 'no message from the other side to quote, not sent'));
    await hoverBar(mid, '[data-tid="message-actions-more"]').catch(e => { throw noQuote(e); });
    if (!(await exists('[data-tid="message-actions-quoted-reply"]', 3000))) { await press('Escape'); throw noQuote(fail(502, 'no "Reply with quote" in Teams, not sent')); }
    await click('[data-tid="message-actions-quoted-reply"]');
    if (!(await waitFor(s => !!document.querySelector(s), `${BOX} card`, 5000))) throw noQuote(fail(502, 'Teams did not add the quote, not sent'));
    if (!(await ensureBoxFocus())) { await clearBox(); throw fail(500, 'compose box lost the focus, not sent'); }
  }
  const lines = text.split('\n');
  left.set(c.id, text);
  try {
    for (let i = 0; i < lines.length; i++) {
      if (i) await press('Enter', SHIFT);
      if (lines[i]) await typeLine(lines[i]);
    }
  } catch (e) { await press('Escape'); await wipe(); throw e; }
  if (!(await here())) throw switched();
  if (plain(await boxText()) !== plain(text)) { // never the text itself in the error: errors go to the log
    await wipe();
    throw fail(500, 'the compose box does not hold the text as typed, not sent');
  }
  if (!(await ensureBoxFocus())) { await wipe(); throw fail(500, 'compose box lost the focus, not sent'); } // not left there as "the user's"
  if (!(await here())) throw switched();
  await press('Enter');
  // Teams empties the box as the message goes: then it went, however long the chat takes to show it. Still there: Teams did not
  // take the Enter, and the text (the app's own) is wiped, so sending again cannot double it.
  // Another chat in sight by then: its box says nothing of this message, and is the user's.
  for (const end = Date.now() + 15_000; !(await run(b => !(document.querySelector(b) as HTMLElement | null)?.innerText.trim(), BOX).catch(() => false)); await sleep(250)) {
    if (!(await here())) throw notSure('chat switched as the message went');
    if (Date.now() > end) { await wipe(); throw fail(500, 'Teams did not take the message, not sent'); }
  }
  left.delete(c.id);
  return { chat: c.title, sent: text };
}

// Opens the GIF tab of the compose-area picker and searches; leaves the picker open.
const RESULTS = '[role="menuitem"]:has(img)';
async function searchGifs(query: string): Promise<{ label: string; src: string }[]> {
  if (!(await exists(BOX, 0))) await openChat(await selfChat()); // the picker lives in a compose area
  const gifTab = () => !!document.querySelector('[data-tid="unified-picker-tab-gifs"]');
  // the button toggles, so click only while the picker is closed; right after load a click can be ignored, so retry.
  // A multi-line draft moves it from "sendMessageCommands-…" to "newMessageCommands-…".
  const FUN = '[data-tid$="MessageCommands-UnifiedFunPicker"]';
  for (let attempt = 1; !(await run(gifTab)); attempt++) {
    if (attempt > 3) throw fail(502, 'GIF picker did not open');
    await exists(FUN, 5000); // the toolbar re-renders while typing
    await click(FUN);
    await waitFor(gifTab, null, 3000);
  }
  await click('[data-tid="unified-picker-tab-gifs"]');
  const input = '[data-tid="unified-picker-content"] input[type="text"]';
  await exists(input, 5000);
  await click(input, -1);
  await press('a', CTRL);
  await insertText(query);
  if (!(await exists(RESULTS, 10_000))) { await press('Escape'); throw fail(404, `no GIF for "${query}"`); }
  await sleep(1500); // results re-render while the search settles
  return run(s => [...document.querySelectorAll(s)].map(x => ({ label: x.getAttribute('aria-label') || '', src: x.querySelector('img')?.src || '' })), RESULTS);
}

export async function gifSearch(query: string, n: number) {
  const list = await searchGifs(query);
  await press('Escape');
  return list.slice(0, n);
}

// With `text` the GIF goes in after it, as one message. The user's own unsent text, picture or file is never sent along or wiped.
export async function sendGif(c: ChatRef, query: string, src?: string, text?: string) {
  // as send: the self-chat or an older one is not in the drawn list (2026-12-16); its box waited for, so the user's text in it
  // is seen below, and the GIF picker does not take the box missing for no chat open
  if (!(await isOpen(c))) { await openAt(c); await exists(BOX); }
  if (plain(await boxText()) || await boxQuote() || await boxHasFiles())
    throw Object.assign(fail(409, 'the compose box has your unsent text, not sent'), { boxTaken: true });
  const no = (status: number, why: string) => Object.assign(fail(status, `${why}, not sent`), { say: 'err.gifNotSent' });
  let label: string;
  try {
    if (text) { await click(BOX); await typeLine(text); }
    const list = await searchGifs(query);
    const i = src ? list.findIndex(g => g.src === src) : Math.max(0, list.findIndex(g => g.label.toLowerCase().includes(query.toLowerCase())));
    if (i < 0) throw no(404, 'chosen GIF is no longer in the results');
    label = list[i].label;
    await click(RESULTS, i);
    if (!(await waitFor(b => !!document.querySelector(b)?.querySelector('img[src*="giphy"]'), BOX, 10_000))) throw no(502, 'GIF did not reach the compose box');
    const typed = plain(await run(b => (document.querySelector(b) as HTMLElement | null)?.innerText ?? '', BOX));
    if (typed !== plain(text ?? '')) throw no(500, 'the compose box does not hold the text as typed');
    if (!(await isOpen(c))) throw no(409, 'chat switched before send');
  } catch (e) { await press('Escape'); await clearBox(); throw e; }
  if (!(await ensureBoxFocus())) throw no(500, 'compose box lost the focus');
  await press('End', CTRL);
  await press('Enter');
  if (!(await waitFor(b => !document.querySelector(b)?.querySelector('img'), BOX))) { await clearBox(); throw no(500, 'Teams did not take the GIF'); }
  return { chat: c.title, gif: label };
}
