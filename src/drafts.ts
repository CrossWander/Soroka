// What a card can do: suggest, improve, send, react, snooze, reject, brief, ask, its whole texts, the hand-off to an AI site; the IPC that serves it
import { isDeepStrictEqual } from 'node:util';
import { BrowserWindow, clipboard, ClipboardItem, screen } from 'electron';
import * as teams from './teams';
import * as teamsSend from './teamsSend';
import { sendDirect, sendTo, forClipboard } from './sendDirect';
import { t } from './i18n';
import * as i18n from './i18n';
import { built, log, errorText, forLog, handle, logged, state, saveState, pending, serial, settings, preload, APP_ICON, data, type Draft, type Msg } from './base';
import * as store from './store';
import { skippedAuthor, notToAi, keptFromAi, forAi } from './filters';
import { replyCard } from './askAnswers';
import { jiraBrief } from './jira';
import { cardUntil, toast, toastDraft, keepCard, dropChannel } from './toast';
import { postToAgent, toAgent } from './agentuse';
import { cardToAi, variantsRequest, handoff, askAi, withContext, variants } from './aiuse';
import { fenced, FENCED, chatLine, indented, line, other } from './cite';
import { showSummary, asked } from './summary';
import { inChat, readHistory, openInTeams, openPostInTeams, currentChat, windowInUse } from './teamsWindow';
import { cardAt, showDrafts, toPanel } from './panel';
import { working } from './titleBar';
import { refreshTray } from './tray';
import { newer, shownTo } from './later';
import { allow as allowAgent, live, revoke, takeSlot } from './autoSend';
import { lookAt } from './agentFiles';
import { takeEnded } from './takes';
import { theirLatest, quoteLine } from './quotes';
import { fileName, fileSize, withFiles } from './shared/files';
import type { SendFile } from './shared/drafts';

// Quick replies: a click puts one into the reply field, the user sends it. None set: the built-in ones of the app's language.
export const quickReplies = () => (settings.quickReplies.trim() || t('quick.default')).split('\n').map(s => s.trim()).filter(Boolean).slice(0, 5);

// a card left with the reply field open and nothing typed for a while: what is typed waits in "Replies", the next cards come.
// "Replies" keeps what the user types there too; a field they emptied gives the card back to the app's text.
handle('draft:keep', (_e, n: string, text: unknown) => {
  const d = state.drafts[askedOnCard(n)];
  if (d?.status !== 'pending' || typeof text !== 'string') return;
  // an AI variant left in the field untouched is still the AI's: it keeps its 🤖 when sent
  Object.assign(d, text.trim() ? { text: text.slice(0, 5000), kept: !d.variants?.some(v => flat(v) === flat(text)) } : { text: '', kept: false });
  draftsChanged();
});

// "Suggest a reply" for the chat the user is looking at: an answer card with variants, sent only on their click.
export async function suggestHere() {
  const c = await currentChat(() => teams.lastMessages(15));
  if (!c) return toast({ title: t('toast.openChat'), message: t('toast.replyHere') });
  const existing = pending().find(d => d.chatId === c.id && replyCard(d));
  let n = existing?.n;
  if (!n) {
    const msgs = forAi(c.more);
    const last = [...msgs].reverse().find(m => !m.mine);
    n = addDraft({ chatId: c.id, title: c.title, note: c.title, last: last ? `${last.author}: ${last.text}` : '', text: '', context: msgs.map(line), kind: 'request', preview: 'preview' in c ? c.preview : undefined });
  }
  await suggestThenShow(n);
}
// The answer window opens once the variants (or the error) are there, without taking the focus: the user may be typing.
// Meanwhile the strip shows Claude at work; with the Teams window hidden, a toast says so, and another when they are done,
// its click opening them ("Nudge" on a card looked dead: the panel opened in the hidden window, 2026-12-16).
export async function suggestThenShow(n: string, hint = '') {
  if (!windowInUse()) toast({ title: state.drafts[n]?.title ?? '', message: t('drafts.busy') });
  await suggest(n, { hint });
  showDrafts();
  if (!windowInUse()) toast({ title: state.drafts[n]?.title ?? '', message: t(state.drafts[n]?.error ? 'toast.replyFailed' : 'toast.replyReady'), long: true, click: () => showDrafts(true, n) });
}
// «Відповісти в чат» (the summary tab): an answer about one chat becomes reply variants — on that chat's request card, or a
// new one, with the answer as what the reply must say.
export async function replyFrom(chatId: string, title: string, answer: string) {
  const real = (await serial(store.readChats)).find(c => c.id === chatId), name = real?.title ?? title; // "Not to AI" goes by the real name; none known: not by the page's
  notToAi(real?.title ?? '', chatId);
  let n = pending().find(d => d.chatId === chatId && replyCard(d))?.n;
  if (!n) {
    const msgs = forAi((await readHistory({ id: chatId, title: name }, 15)).msgs);
    const last = [...msgs].reverse().find(m => !m.mine);
    n = addDraft({ chatId, title: name, note: name, last: last ? `${last.author}: ${last.text}` : '', text: '', context: msgs.map(line), kind: 'request', preview: real?.preview });
  }
  await suggestThenShow(n, answer);
}
handle('summary:reply', logged('summary reply', (_e, chatId: string, title: string, answer: string) => replyFrom(String(chatId), String(title), String(answer))));
// "Improve my text": what the user typed in the open chat comes back as a card with versions; sending one replaces their text.
export async function improveHere() {
  const c = await currentChat(async () => ({ text: (await teamsSend.boxText()).trim(), msgs: await teams.lastMessages(10) }));
  const text = c?.more.text;
  if (!c || !text) return toast({ title: t('toast.writeFirst'), message: t('toast.improveHere') });
  for (const d of pending()) if (d.chatId === c.id && d.kind === 'improve') state.drafts[d.n].status = 'rejected'; // one card per chat: the newest text
  await suggestThenShow(addDraft({ chatId: c.id, title: c.title, note: t('drafts.improveNote', { title: c.title }), last: text, text: '', context: forAi(c.more.msgs).map(line), kind: 'improve', preview: 'preview' in c ? c.preview : undefined }));
}

export function draftsChanged() {
  saveState();
  toPanel('drafts'); // the answers, and the count on the tab
  refreshTray();
}

// "Suggest a reply": three variants into the answer card; the first one also into its text field. One run per card at a time:
// asked again meanwhile (the toast's ✨ while drafts mode is at it), the caller waits for the run going on.
const suggesting = new Map<string, Promise<void>>();
// auto: a run nobody clicked for (drafts mode, a message that joined a card, one that came while the AI wrote). Others' messages start those, so
// they go to an AI without tools alone (aiuse.ts askAi) and are few: 3 at once, 6 an hour for a chat, 40 in all. Past them the card has
// none, its ✨ still makes them. take: false only asks
const autoRuns = new Map<string, { sent: number[] }>([['', { sent: [] }]]);
let autoNow = 0;
export function mayAuto(chatId: string, take = true) {
  const now = Date.now(), all = autoRuns.get('')!, chat = autoRuns.get(chatId) ?? { sent: [] }, room = (a: { sent: number[] }, most: number) => a.sent.filter(x => now - x < 3_600_000).length < most;
  if (autoNow >= 3 || !room(all, 40) || !room(chat, 6)) return false;
  if (take) { takeSlot(all, now, 40); takeSlot(chat, now, 6); autoRuns.set(chatId, chat); }
  return true;
}
export function suggest(n: string, { hint = '', auto = false } = {}): Promise<void> {
  const d = state.drafts[n];
  if (d?.status !== 'pending') return Promise.resolve();
  const going = suggesting.get(n);
  if (going) return hint ? going.then(() => suggest(n, { hint, auto })) : going; // what the user asked for comes after the run going on
  d.busy = true; delete d.error; delete d.failed; draftsChanged(); // a send's error leaves the card, and its red mark with it
  if (auto) autoNow++;
  const run = (async () => {
    let stale = false; // a newer message came while the AI wrote: these answered the one before
    try {
      await working(t('busy.reply', { title: d.title }), async () => {
        const was = d.last;
        await cardToAi(d);
        await withContext(d);
        const made = await variants(d, hint.trim().slice(0, 1000), auto);
        if ((stale = d.last !== was)) return;
        d.variants = made;
        if (!d.text || hint) { d.text = made[0] ?? ''; d.kept = false; } // the user's own text stays, unless they asked anew
      });
    } catch (e) { d.error = errorText(e); log('suggest:', forLog(e)); }
    finally {
      d.busy = false; suggesting.delete(n);
      if (auto) autoNow--;
      if (!auto) d.ready = Date.now(); // the user asked (✨, "Improve", "Nudge"); drafts mode's own runs are auto
      draftsChanged();
    }
    if (stale && mayAuto(d.chatId)) await suggest(n, { hint, auto: true }); // the newest message gets its own; it started this run, not a click
  })();
  suggesting.set(n, run);
  return run;
}

export const withLabel = (t: string) => (settings.label && !t.startsWith('🤖') ? `🤖 ${t}` : t);

export function addDraft(d: Omit<Draft, 'status' | 'at'>) {
  const n = String(state.nextDraft++);
  state.drafts[n] = { ...d, status: 'pending', at: Date.now() };
  draftsChanged();
  return n;
}

// What an agent wrote for the user to send, its reply or its question to a colleague, in the corner: to whom, the words as they
// go, each file's size and whole path, with «Надіслати» and «Відхилити» (2026-12-27: «неудобно, что нужно заходить, смотреть, а
// потом подтверждать»). The card itself leads to the one in «Відповіді», where the words can be changed. Where it goes and the files come first,
// the agent's own note and the quote under them, then the words; what does not fit is read before Send works (web/toast/card.ts act).
// One Soroka prepared by itself (d.take) says so over the words; with no answer in it the question goes to the agent instead.
const agentKey = (n: string) => `draft:${n}`;
export function agentCard(n: string) {
  const d = state.drafts[n], { text, files, take } = d, project = d.ask?.project ?? d.project ?? '', { locale } = i18n.current();
  const words = text && !d.kept ? withLabel(text) : text, list = files?.map(f => `📎 ${fileName(f.path)} · ${fileSize(f.size, locale)}\n${f.path}`).join('\n');
  const head = [d.to ?? d.title, d.alike, list, !d.ask && d.note && d.note !== d.title && t('agent.note', { note: d.note }), (d.post || take) && d.last && `↩ ${d.last}`, d.quote && !(take && d.last) && quoteLine(d.quote), ...takeLines(d)].filter(Boolean).join('\n');
  const send = { label: t('act.send'), run: () => sendShown(n, text, files) };
  const agent = { label: t('card.agent'), run: () => cardToAgent(n).catch(e => { toast({ title: d.title, message: errorText(e), tone: 'error' }); }) };
  toast({ title: takeTitle(d) || t(d.ask ? 'toast.agentAsks' : project === 'Claude' ? 'toast.claudeSuggests' : 'toast.agentSuggests', { project }),
    message: [head, words].filter(Boolean).join('\n\n'),
    tone: 'accent', long: true, full: true, sends: !take || !!text, channel: agentKey(n), click: () => showDrafts(true, n),
    actions: [take && !text ? agent : send, { label: t('drafts.reject'), run: () => reject(n) }] });
}
// The minute before an answer goes by itself (takes.ts), words: all that goes. Each way off this card but «Надіслати зараз» stops it, the answer stays in «Відповіді»
export function minuteCard(n: string, words: string, on: { up: () => void; held: (on: boolean) => void; now: () => unknown; stop: () => void }) {
  const d = state.drafts[n], { marked } = d.take ?? {};
  toast({ title: t(d.post ? 'take.inThread' : 'take.inChat', { left: '{left}' }), message: [[d.to, `↩ ${d.last}`, ...takeLines({ ...d, take: { files: [], branch: '', marked } })].join('\n'), words].join('\n\n'),
    tone: 'accent', stay: true, full: true, sends: true, first: true, until: null, channel: agentKey(n), up: on.up, held: on.held, gone: on.stop, click: () => { on.stop(); showDrafts(true, n); },
    actions: [{ label: t('act.sendNow'), run: on.now }, { label: t('act.dontSend'), run: on.stop }] });
}
export const minuteEnds = (n: string, until: number | null) => cardUntil(agentKey(n), until);
export const dropCard = (n: string) => dropChannel(agentKey(n));
// What such a card says of the look, one source for the corner and for «Відповіді» (drafts:get)
const takeTitle = ({ take, text }: Draft) => (!take ? '' : !text ? t(`take.${take.why ?? 'none'}`) : take.adds ? t('take.adds') : '');
function takeLines({ take, text }: Draft): string[] {
  if (!take) return [];
  const time = (at: number) => new Date(at).toLocaleTimeString(i18n.current().locale, { hour: '2-digit', minute: '2-digit' });
  const { others, marked, unmarked, files, branch, pictures, why } = take;
  return [others?.length && t('take.others', { who: others.map(o => `${o.who} (${time(o.at)})`).join(', ') }),
    marked && t(text ? 'take.marked' : 'take.markedYours', { time: time(marked) }), unmarked && t(`take.unmarked.${unmarked}`),
    files.length && t('take.looked', { files: files.join(', ') + (branch && ` (${branch})`) }),
    pictures && t('take.pictures', { n: pictures }), text && why && t(`take.${why}`)].filter(x => !!x) as string[];
}
// A card to the user's agent. A message's: by its question or the period picked under ▾. Of Soroka's own look: the post whole, or the chat by the
// question; the agent's reply comes on a card of its own, so this one is over once handed.
async function cardToAgent(n: string, period: unknown = 'q') {
  const d = state.drafts[n];
  if (!d || (d.take && d.status !== 'pending')) throw new Error(t('err.handled'));
  if (toastDraft === n) keepCard(); // the user waits on its card: it stays
  await cardToAi(d);
  const chat = () => toAgent({ chatId: d.chatId, title: d.title, period: ['q', 'd0', 'd7', 'n50'].includes(String(period)) ? String(period) : 'q', since: d.agentReply?.at });
  if (!d.take) return chat();
  if (d.post) await postToAgent({ conv: d.chatId, mid: d.post, total: 0 }, true); // its toasts are its own
  else toast({ title: t('card.agentDone', { name: await chat() }), message: d.title });
  reject(n, 'handed');
  return '';
}
handle('draft:agent', logged('agent', (_e, n: string, period: unknown) => cardToAgent(String(n), period)));
// «Надіслати» there sends what that card showed. Something the user could not see on it (words changed in «Відповіді» since, a
// new message in the chat, there too when it joined the card: watcher.ts scan; a send before that may have gone) sends nothing:
// the card in «Відповіді» has it, and says why.
async function sendShown(n: string, text: string, files?: SendFile[]) {
  const d = state.drafts[n];
  if (d?.status !== 'pending') return toast({ title: d?.title ?? '', message: t('err.handled') });
  const why = d.later?.length || d.kind !== 'request' ? t('drafts.laterNew') : d.text !== text ? t('drafts.textNew') : d.failed && d.error;
  if (why) { d.error = why; draftsChanged(); return showDrafts(true, n); }
  // a failure has a toast of its own (sendFailed)
  await sendDraft(n, text, !!d.quote, false, false, files).catch(e => { if ((e as { held?: boolean }).held) showDrafts(true, n); else log('send from the corner:', forLog(e)); });
}
function reject(n: string, how: 'dismissed' | 'handed' = 'dismissed') {
  const d = state.drafts[n];
  if (d?.take && d.status === 'pending') takeEnded(d, how);
  if (d?.status === 'pending') { d.status = 'rejected'; delete d.context; delete d.msgs; }
  dropChannel(agentKey(n));
  draftsChanged();
}

// A reaction from Teams' full set, from a toast or an answer card: a small picker window like a menu.
function showReactions(n: string) {
  if (!state.drafts[n]) return;
  reactWin?.close();
  const { workArea: wa } = screen.getPrimaryDisplay();
  const win = reactWin = new BrowserWindow({ width: 380, height: 470, x: wa.x + wa.width - 396, y: wa.y + wa.height - 486, show: false, icon: APP_ICON,
    frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, title: t('react.title', { title: '' }), webPreferences: { preload } });
  win.setContentProtection(true); // it names the chat: out of a shared screen, as the card it opens from
  win.loadFile(built('react'), { query: { n } });
  win.once('ready-to-show', () => win.show());
  win.on('blur', () => { if (!win.isDestroyed()) win.close(); }); // like a menu
  win.on('closed', () => { if (reactWin === win) reactWin = null; });
}
let reactWin: BrowserWindow | null = null;
// The reaction goes on the other side's latest message; it counts as an acknowledgement: no "still waiting" reminder after it.
async function react(n: string, emoticon: string, tab: number, quiet = false) { // quiet: the card it came from says so itself
  const d = state.drafts[n];
  if (!d) throw new Error(t('err.handled'));
  const r = await inChat(d.chatId, () => teamsSend.react({ id: d.chatId, title: d.title }, emoticon, tab));
  log(`react: ${emoticon}, ${'how' in r ? r.how : 'from the picker'}`); // a failure is logged by the handler (logged)
  d.reminded = true;
  state.reactions = [emoticon, ...state.reactions.filter(x => x !== emoticon)].slice(0, 12);
  saveState();
  reactWin?.close();
  if (!quiet) toast({ title: t('toast.reacted', { title: d.title }), message: d.last });
}
// "Remind me later": the card leaves the answers window and comes back as a toast at that time. -1 = tomorrow at 9:00;
// in the small hours (before 5:00) "tomorrow" is the coming morning, as the user means it.
function snooze(n: string, minutes: number) {
  const d = state.drafts[n];
  if (d?.status !== 'pending') return;
  const morning = new Date();
  if (morning.getHours() >= 5) morning.setDate(morning.getDate() + 1);
  morning.setHours(9, 0, 0, 0);
  d.remindAt = minutes < 0 ? morning.getTime() : Date.now() + minutes * 60_000;
  delete d.back; // put off again: it waits for its time, not for the user's click
  delete d.hushed; // nor for the quiet hours to end: it came at once after them, and again at its time (2026-12-16)
  dropChannel(agentKey(n));
  draftsChanged();
}

// A text with no whitespace: the card's one-line field drops a variant's line breaks
const flat = (s: string) => s.replace(/\s+/g, '');
// One send per card at a time: a second Enter or click while it goes out is turned down, never a second message. The panel
// hears of it (drafts:get) and locks the card.
const sending = new Set<string>();
export const isSending = (n: string) => sending.has(n);
// allow: «Надіслати й дозволити до кінця дня» on an agent's card in a one-on-one: the agent may write there by itself today.
// told: the user said yes in the agent's own session, no card before it (api.ts agentReply): the one after says where it went and shows the whole text
// quote: with the message the card quotes (Draft.quote), a card with none quotes the other side's latest (its checkbox): the one it shows, or a newer
// one holds this click and stands on the card for the next
// seen: the files the card pressed shows; a page that shows others, or none (a toast), sends nothing
export async function sendDraft(n: string, text: string, quote = false, allow = false, told = false, seen?: unknown) {
  const d = state.drafts[n];
  if (d?.status !== 'pending') throw new Error(t('err.handled'));
  if (!text.trim()) { if (!d.files) throw new Error(t('err.empty')); text = ''; } // files can go with no text
  if (sending.has(n)) throw new Error(t('err.sending'));
  sending.add(n);
  try {
    toPanel('drafts'); // nothing to save yet: a full disk must not stop the message
    // the AI's text gets the 🤖 label; text the user rewrote or typed (kept) is the user's own words, and so is the app's ready nudge.
    // A variant the card's one-line field lost its line breaks in goes as the AI wrote it.
    const variant = d.variants?.find(v => flat(v) === flat(text));
    if (variant) text = variant;
    const fromAi = !!variant || (text === d.text && !!d.text && d.kind !== 'nudge' && !d.kept);
    const out = fromAi ? withLabel(text) : text;
    // an agent's reply: what came into its chat since the card last showed it holds this click and joins the card, the next
    // click sends (later.ts); no local data to look in: it goes
    if (d.since !== undefined) {
      const fresh = await newer(d, shownTo(d)).catch(e => { log('send: no look at the chat:', errorText(e)); return null; });
      if (fresh?.length) {
        d.later = [...(d.later ?? []), ...fresh].slice(-10);
        log(`send held: ${fresh.length} new in the chat since the card showed it`);
        throw Object.assign(new Error(t('drafts.laterNew')), { held: true, later: d.later });
      }
    }
    // what was shown is what goes: changed since, the card shows it anew and the next click sends that
    const files = d.files, same = async () => {
      const now = await lookAt(files!.map(f => f.path), data).catch(() => null);
      if (!now) throw new Error(t('err.fileGone'));
      if (!isDeepStrictEqual(now, files)) { d.files = now; throw new Error(t('err.fileChanged')); }
    };
    if (files) {
      if (!told && !isDeepStrictEqual(seen, files)) throw new Error(t('err.fileChanged'));
      await same();
    }
    const c = { id: d.chatId, title: d.title };
    if (d.post) await sendTo(c, out, undefined, undefined, d.post); // into that channel post's thread; no quote there, it stands under the post
    else if (d.kind === 'improve') await inChat(d.chatId, () => teamsSend.send(c, out, { replace: d.last }));
    else {
      const attach = files && { files, same }, q = !quote ? undefined : d.quote ?? (files ? undefined : await theirLatest(d.chatId));
      const shown = d.msgs?.at(-1)?.text ?? d.last;
      if (q && !d.quote && !teams.isShown(shown, q.text)) { d.quote = q; throw Object.assign(new Error(t('drafts.quoteNew')), { held: true }); }
      if (quote && !q && !files) await inChat(d.chatId, () => teamsSend.send(c, out, { quote: { shown } })); // no local data to find it in
      else await sendTo(c, out, attach, q);
    }
    d.status = 'sent';
    if (d.take) takeEnded(d, fromAi ? 'sent' : 'changed');
    dropChannel(agentKey(n));
    if (d.from === 'ai') d.sentAt = Date.now(); // an agent's message: a new one in its chat answers it (askAnswers.ts agentReplyTo)
    if (d.ask) d.ask.sent = Date.now(); // an agent's question: its answers count from now (asks.ts)
    if (allow && d.from === 'ai' && d.direct && d.project && d.agent && !d.ask && !d.post && !d.files) {
      state.autoSend = allowAgent(state.autoSend, { chatId: d.chatId, title: d.title, project: d.project, agent: d.agent }, Date.now());
      saveState();
      log(`auto-send: ${d.project} may write into a one-on-one by itself today`);
    }
    delete d.error; delete d.context; delete d.msgs;
    toast(told ? { title: t('toast.agentSentTo', { title: d.title }), message: [d.to, withFiles(out, d.files), quote && d.quote && quoteLine(d.quote)].filter(Boolean).join('\n'), long: true, full: true, first: true, click: () => (d.post ? openPostInTeams(d.chatId, d.post) : openInTeams(d.chatId)) }
      : { title: t('toast.sent'), message: `${d.title}: ${withFiles(text, d.files)}` });
  } catch (e) {
    // a held send is a look, not a failure (2026-12-17: «сделай удержание спокойнее»): its line stays on the card (d.error, the
    // card shows it in the strip's amber), no «Не надіслано», not marked failed
    if ((e as { held?: boolean }).held) { d.error = (e as Error).message; throw e; }
    throw sendFailed(n, e);
  } finally { sending.delete(n); draftsChanged(); }
}
// An answer that goes by itself after its minute, or by «Надіслати зараз» there (takes.ts): the words of that card, by Teams' own command alone.
// still: asked as its turn comes, the last word. false: that said no, or no such command here; nothing went. Not confirmed: thrown, the user is told to look, as after any send
export async function sendTaken(n: string, words: string, still: () => Promise<boolean>): Promise<boolean> {
  const d = state.drafts[n];
  const begin = async () => { const on = await still(); if (on) { sending.add(n); draftsChanged(); } return on; }; // till then the user may take it up
  try {
    if (!(await sendDirect({ id: d.chatId, title: d.title }, words, [], d.quote, d.post, begin))) return false;
    Object.assign(d, { status: 'sent', sentAt: Date.now() });
    delete d.error;
    toast({ title: t('toast.sent'), message: `${d.to}\n${words}`, tone: 'accent', long: true, full: true, first: true, click: () => (d.post ? openPostInTeams(d.chatId, d.post) : openInTeams(d.chatId)) });
    return true;
  } catch (e) { throw sendFailed(n, e); }
  finally { sending.delete(n); draftsChanged(); }
}
// A send that failed, on its card and in a toast; the error as the user reads it
export function sendFailed(n: string, e: unknown) {
  const d = state.drafts[n], err = failedCard({ id: d.chatId, title: d.title }, e, () => showDrafts(true, n));
  d.error = errorText(err); d.failed = true;
  draftsChanged();
  return err;
}
// Its toast alone: what an agent sent through a card that asks first (api.ts) has no card in the panel. unsure: it may have
// gone (sendDirect.ts); say: the text for the user, the error's own one is for the log (teamsSend.ts)
export function failedCard(c: { id: string; title: string }, e: unknown, click = () => openInTeams(c.id)) {
  // the user's own words wait in this app's Teams window, not the Teams app they look at: the window opens on them
  const { boxTaken: taken, say, unsure } = e as { boxTaken?: boolean; say?: string; unsure?: boolean };
  const err = taken ? new Error(t('err.boxTaken')) : say ? Object.assign(new Error(t(say)), { unsure }) : e;
  if (err !== e) log('send refused:', errorText(e)); // which check, how far the files got: the shown text covers them all
  if (taken) openInTeams(c.id);
  toast({ title: t(unsure ? 'toast.sentUnsure' : 'toast.notSent'), message: `${c.title}: ${errorText(err)}`, tone: 'error', long: true, first: true, click }); // first: never lost in a burst of cards
  return err;
}

handle('drafts:get', () => { const at = cardAt(); return pending().map(d => ({ ...d, ...(sending.has(d.n) && { sending: true }), ...(d.n === at && { here: true }), ...(d.take && { took: [takeTitle(d), ...takeLines(d)].filter(Boolean) }) })); });
// «Доступ агентів»: the agents' leaves for today, each taken back there (autoSend.ts)
handle('autosend:list', () => live(state.autoSend, Date.now()));
handle('autosend:revoke', (_e, chatId: string, project: string) => {
  state.autoSend = revoke(state.autoSend, String(chatId), String(project));
  saveState();
  log(`auto-send: ${project}'s leave taken back`);
  return live(state.autoSend, Date.now());
});

// A card stays up while the user is at it, and its chat may be read meanwhile elsewhere (the phone, the Teams window):
// "read" only closes a card nobody asked anything of. Asked on the card after all, the message waits for its answer again.
const askedOnCard = (n: unknown) => { const k = String(n), d = state.drafts[k]; if (d?.status === 'read') d.status = 'pending'; return k; };
handle('draft:send', logged('send', (_e, n: string, text: string, quote: unknown, allow: unknown, files: unknown) => sendDraft(askedOnCard(n), text, quote === true, allow === true, false, files)));
handle('react:open', (_e, n: string) => showReactions(String(n)));
handle('react:get', (_e, n: string) => ({ title: state.drafts[String(n)]?.title ?? '', recent: state.reactions }));
handle('react:pick', logged('react', (_e, n: string, id: string, tab: number, quiet: unknown) => {
  if (!/^[\w-]{1,80}$/.test(String(id)) || !Number.isInteger(tab) || tab < 1 || tab > 9) throw new Error('bad reaction');
  return react(String(n), String(id), tab, quiet === true);
}));
// the variants come back to the caller: a card asks for a snoozed draft too, which the answers list leaves out
// hint: what the reply must say, typed by the user before ✨
handle('draft:suggest', async (_e, n: string, hint: unknown) => {
  await suggest(askedOnCard(n), { hint: typeof hint === 'string' ? hint : '' });
  const d = state.drafts[String(n)];
  return { variants: d?.variants ?? [], error: d?.status === 'pending' ? d.error : t('err.handled') }; // answered meanwhile: say so, not nothing
});
// A message Teams' preview cut ends with "…": its whole text is in the chat, read on the user's click (read on screen, Teams
// then marks the chat read). Matched by its beginning, among the chat's last 30 messages; one not found stays as it is.
// A short one ending with "…" is whole as it is (the preview cuts at ~110 characters, the author's name included).
const cut = (m: Msg) => m.text.length >= 50 && m.text.endsWith('…');
async function wholeMsgs(n: string) {
  if (toastDraft === n) keepCard(); // the user waits on its card: it stays, as when typing in it
  const d = state.drafts[n];
  if (!d?.msgs?.some(cut)) return d?.msgs ?? [];
  const { msgs: read } = await working(t('busy.reading', { title: d.title }), () =>
    readHistory({ id: d.chatId, title: d.title }, 30, { veil: t('veil.reading', { title: d.title }) }))
    .catch(e => { log('whole text:', errorText(e)); throw new Error(t('err.whole')); });
  for (const m of (d.msgs ?? []).filter(cut)) { // the card was closed in "Replies" meanwhile: nothing to fill
    const head = teams.plain(m.text.slice(0, -1));
    // the author too, whom the preview may name by a part of the name: another's message may begin the same
    const whole = read.findLast(x => !x.mine && teams.plain(x.text).startsWith(head) && (m.who ?? '').split(/\s+/).every(w => x.author.includes(w)));
    if (whole) m.text = whole.text;
  }
  saveState();
  return d.msgs ?? [];
}
handle('draft:whole', logged('whole text', (_e, n: string) => wholeMsgs(String(n))));
// "Brief": what a card's messages say, in a few lines, on the user's click; the whole texts first, where Teams cut them
handle('draft:brief', logged('brief', async (_e, n: string) => {
  const d = state.drafts[String(n)];
  if (!d?.msgs?.length) return { text: '', msgs: [] };
  await cardToAi(d);
  const msgs = await wholeMsgs(String(n)).catch(() => d.msgs ?? []); // the chat did not open: in brief from what the card has
  const text = await working(t('busy.brief', { title: d.title }), () => askAi({
    system: 'You tell the user in brief what these work chat messages say; "Me" is the user. '
      + `Write in ${i18n.current().name}, 2 to 4 short sentences: first what they want from the user, if anything, then the rest. `
      + `Name who said what when several people write. No Markdown. ${FENCED}`,
    prompt: cardChat(d, msgs) }, 'draftModel', AbortSignal.timeout(60_000)));
  return { text: text.trim(), msgs };
}));
// A card's messages for the AI ("Brief", "Ask"): the words of people kept from the AI stay out.
function cardChat(d: Draft, msgs: Msg[]) {
  const told = msgs.filter(m => !m.who || !skippedAuthor(m.who, m.from));
  if (!told.length) throw keptFromAi(msgs[0]?.who ?? d.title);
  return fenced([chatLine(d.title), ...told.map(m => indented(`${other(m.who ?? d.title)}: ${m.text}`))].join('\n'));
}
// "Ask" in a card: the user's question about its messages, answered in the card; the whole texts first, where Teams cut them
handle('draft:ask', logged('card question', async (_e, n: string, question: unknown) => {
  const d = state.drafts[String(n)], q = typeof question === 'string' ? question.trim().slice(0, 500) : '';
  if (!d?.msgs?.length || !q) return { text: '', msgs: d?.msgs ?? [] };
  if (settings.aiOff) throw new Error(t('toast.aiOff'));
  await cardToAi(d);
  const msgs = await wholeMsgs(String(n)).catch(() => d.msgs ?? []);
  const told = msgs.filter(m => !m.who || !skippedAuthor(m.who, m.from)); // the issues they name stay out too, as their words (2026-12-16)
  const text = await working(t('summary.asking', { title: d.title }), async () => askAi(asked(q, cardChat(d, msgs) + await jiraBrief(told.map(m => m.text))), 'summaryModel', AbortSignal.timeout(60_000)));
  return { text: text.trim(), msgs };
}));
// "Carry on in Summary": the card's question and answer go on in the summary tab, by question
handle('draft:continue', (_e, n: string, talk: unknown) => {
  const d = state.drafts[String(n)], { q, a } = (talk ?? {}) as { q?: unknown; a?: unknown };
  if (d) showSummary(d.chatId, undefined, { period: 'q', history: [{ q: String(q ?? '').slice(0, 2000), a: String(a ?? '').slice(0, 2000) }] }, d.title);
});
handle('draft:open', (_e, n: string) => { const d = state.drafts[n]; if (d) void (d.post ? openPostInTeams(d.chatId, d.post) : openInTeams(d.chatId)); });
handle('draft:snooze', (_e, n: string, minutes: number) => snooze(String(n), [30, 60, 180, -1].includes(Number(minutes)) ? Number(minutes) : 60));
handle('draft:reject', (_e, n: string) => reject(n));
handle('draft:copy', (_e, text: string) => clipboard.write([new ClipboardItem(forClipboard(String(text)))]));

handle('draft:handoff', logged('reply handoff', async (_e: unknown, n: string) => {
  const d = state.drafts[n];
  if (d?.status !== 'pending') throw new Error(t('err.handled'));
  await cardToAi(d);
  await withContext(d);
  await handoff(variantsRequest(d), 'draftModel');
}));
