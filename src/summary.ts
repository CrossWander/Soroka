// Summaries: the summary tab and its runs, the request for one chat or several, «Запитати», the summary without AI, the morning card
import * as teams from './teams';
import * as digest from './digest';
import { t } from './i18n';
import * as i18n from './i18n';
import { byQuestion, marksOf, type Talk } from './handoff';
import { log, errorText, forLog, settings, state, saveState, serial, type Summary } from './base';
import { aiSkipped, lastHidden, forAi, notToAi, quiet, screenBusy } from './filters';
import { askAi, aiReady, when, type Request } from './aiuse';
import { fenced, FENCED, indented, HOW, DAYS, CITE, today, transcript, cited, linked, aged, type Source } from './cite';
import { toast } from './toast';
import { jiraBrief } from './jira';
import { showTeams, teamsWin, inChat, readHistory, openId } from './teamsWindow';
import { status, pageAge, chatsBack } from './pageLoad';
import { openPanel, panelTab } from './panel';
import { working } from './titleBar';
import * as store from './store';
import { recentChats } from './storeMap';
import { powerMonitor } from 'electron';
import type { ChatItem, NestItem, Preset } from './shared/drafts';
import { codeAnswer } from './agentuse';
import { askAll } from './askAll';
import { channelPosts, OLDER } from './channelSummary';
import { decidedIn, decisions, keep, keptFor, replacedIn, withKept } from './decisions';
import type { Message } from './teams';

// The panel's summary tab, with the chat picked; the user chooses the period and starts it. With a result: shows a summary
// made already (the morning card's, or one that went on after the panel was closed). From the tray or a toast the window comes up.
// talk: a question asked in a card goes on here — its period and the talk so far; resume: a code answer's session.
// title: the chat's name, for a chat the tab's list has not (older than its 14 days, the self-chat; 2026-12-16).
// The window comes up every time, as for the answers: one behind other programs or under the settings hid the tab (2026-12-16).
export function showSummary(chatId?: string, result?: Preset['result'], talk?: { period: string; history: Talk[]; resume?: string }, title?: string) {
  showTeams();
  const page = openPanel('summary'), preset = { chatId, title, result, ...talk };
  if (page.isLoading()) page.once('did-finish-load', () => page.send('summary:preset', preset)); else page.send('summary:preset', preset);
}
// The chats and the channels to pick from; the one open in Teams is marked, and joins them if they have not got it (an old chat, the
// self-chat, a channel quiet for a month): the tab comes up with it picked. The log says what was open: a channel's id is read from Teams' own code
export async function summaryChats(): Promise<ChatItem[]> {
  const [chats, at] = await serial(async () => [await store.readChats(), await openId()] as const);
  const list = [...recentChats(chats.filter(c => c.type !== 'self'), Date.now()), ...(await store.channelList()).map(c => ({ ...c, type: 'channel' }))].map(({ id, title, type }) => ({ id, title, type }));
  if (at && !list.some(c => c.id === at)) {
    const c = chats.find(x => x.id === at), title = c?.title ?? await store.place(at);
    if (title) list.push({ id: at, title, type: c?.type ?? 'channel' });
  }
  const open = list.find(c => c.id === at);
  log(`summary tab: ${open ? `a ${open.type === 'channel' ? 'channel' : 'chat'} open` : at ? 'what is open has no name' : 'nothing open, or not told'}`);
  return list.map(c => (c === open ? { ...c, open: true } : c));
}
export const summaryRuns = new Map<string, AbortController>(); // per chat: several go on at once, the summary page (one at a time) holds their number
let onScreen = ''; // the chat picked in the tab: another's result comes as a toast
export const summaryAt = (chatId: string) => { onScreen = chatId; };
// The last summary of each chat is kept, so one that finished unseen can be opened later from the summary window.
function remember(chatId: string, r: Summary & { at: number }) {
  if (!r.count) return; // "no messages in this period" is not worth keeping
  state.summaries[chatId] = r;
  for (const [id] of Object.entries(state.summaries).sort(([, a], [, b]) => b.at - a.at).slice(30)) delete state.summaries[id]; // ponytail: 30 chats
  saveState();
}
// «Очистити» in the tab. The decisions stay: a list of their own (decisions.ts)
export function forget(chatId: string) { delete state.summaries[chatId]; saveState(); log('summary: cleared'); }
// A summary from the panel. Unless the user is looking at its chat in the tab, the result, or why there is none, comes as a toast.
export async function windowSummary(page: Electron.WebContents, chatId: string, title: string, period: string, ask: Ask): Promise<Summary> {
  summaryRuns.get(chatId)?.abort();
  const run = new AbortController();
  summaryRuns.set(chatId, run);
  if (summaryRuns.size > 1) log(`summaries going on at once: ${summaryRuns.size}`);
  const unseen = () => page.isDestroyed() || panelTab !== 'summary' || onScreen !== chatId || !teamsWin.isFocused();
  const what = ask.code ? 'code question' : ask.question ? 'question' : 'summary';
  try {
    // stopped, it ends at once: it may be waiting for another's reading, which takes a minute on screen
    const stopped = new Promise<never>((_, no) => run.signal.addEventListener('abort', () => no(new Error(t('err.stopped')))));
    const r = { ...await Promise.race([windowAnswer(chatId, title, period, ask, run.signal), stopped]), at: Date.now() };
    if (!ask.question && chatId !== '+') remember(chatId, r); // an answer, or a pick of chats, is not "the last summary" of anything
    log(`${what}: ${r.count} ${chatId.length === 1 ? 'chats' : 'messages'}`);
    if (unseen()) toast({ title: t(ask.question ? 'toast.answerReady' : 'toast.summaryReady', { title }), message: r.text.replace(/\s+/g, ' ').slice(0, 160),
      tone: 'accent', long: true, click: () => (ask.question // an answer opens with the talk it belongs to, a follow-up goes with it
        ? showSummary(chatId, undefined, { period, history: [...(ask.history ?? []), { q: ask.question, a: r.text, refs: r.refs, ...(r.found ? { found: r.found } : {}) }], resume: r.resume }, title) : showSummary(chatId, r, undefined, title)) });
    return r;
  } catch (e) {
    log(`${what}:`, run.signal.aborted ? 'stopped' : forLog(e));
    if (unseen() && !run.signal.aborted) toast({ title: t('toast.summaryFailed', { title }), message: errorText(e), tone: 'error', long: true, click: () => showSummary(chatId, undefined, undefined, title) });
    throw e;
  } finally { if (summaryRuns.get(chatId) === run) summaryRuns.delete(chatId); }
}

// The last n messages, those newer than `since`, or those after the user's own last message; at most 500.
// plain: for the summary without AI, so the "Not to AI" chats are read too; not when a Claude session asks (session):
// it is AI too. local: never the screen, no chat opened — the morning card, which nobody asked for
// cite: the messages get numbers for the AI to name, sources what each stands for (cite.ts); only for an answer that comes back here
type Range = { n?: number; since?: number; afterMine?: boolean; signal?: AbortSignal; plain?: boolean; session?: boolean; gap?: number; local?: boolean; cite?: boolean }; // gap: "by question" (handoff.byQuestion)
// parts: the messages read, for the summary without AI; posts, postOf: a channel's, how many posts were read and which post a message is in;
// settled: messages that are no open questions, whatever the AI says (channelSummary.ts)
type Found = Request & { count: number; from: string; parts: digest.Part[]; sources: Source[]; posts?: Summary['posts']; postOf?: Map<Message, string>; settled?: string[] };
// «Запитати»: the user's own question about the chats instead of a summary, answered from the transcripts only.
// history: this talk's earlier questions and answers, so a follow-up ("and who does it?") is understood; more: rules for messages with
// times or numbers (a card's have none).
// The answers were made from others' messages: data too, inside marks of their own
export const earlier = (history: Talk[]) => (history.length ? `\n\nEarlier in this conversation:\n${fenced(history.flatMap(x => [`Q: ${x.q}`, `A: ${x.a}`]).map(indented).join('\n'))}` : '');
export const asked = (question: string, prompt: string, history: Talk[] = [], more = ''): Request => ({
  system: 'You answer the user\'s question about their work chats; "Me" in the transcripts is the user. '
    + `Use only the transcripts; when they do not have the answer, say so. Write in ${i18n.current().name}, briefly. `
    + `${more}No Markdown: no asterisks, hashes or backticks. ${FENCED}`,
  prompt: `${prompt}${earlier(history)}\n\nQuestion: ${question}`,
});
// A summary of one chat or channel (what): its sections; cite: the first number of an open question tells how long it waits (cite.ts aged)
const summarize = (what: string, rules: string, cite?: boolean) => `You summarize ${what}; "Me" in the transcript is the user. `
  + `Write in ${i18n.current().name}, briefly: at most 10 points for the whole summary, one or two lines each. `
  + `Sections ${['sum.main', 'sum.decided', 'sum.onMe', 'sum.open'].map(k => `"${t(k)}"`).join(', ')}: the section name on its own line, points start with "• "; skip empty sections. `
  + `No Markdown: no asterisks, hashes or backticks. ${HOW}${rules}${cite ? 'For an open question, the first of its numbers is the message that asks it. ' : ''}${FENCED}`;
// Reads the chat (read on screen, Teams marks it read) and builds the request; undefined when the period has no messages.
async function summaryRequest(chatId: string, title: string, { n = 500, signal, plain: open, session, gap, cite, ...period }: Range, question?: string, history?: Talk[]): Promise<Found | undefined> {
  const plain = open && !session;
  if (!plain) notToAi(title, chatId);
  const { msgs: all, cacheFrom } = await working(t('busy.reading', { title }), () => readHistory({ id: chatId, title }, Math.min(n, 500), { ...period, signal, veil: t('veil.reading', { title }) })
    .catch(e => { throw (e as { switched?: boolean }).switched ? new Error(t('err.chatSwitched')) : e; }));
  const read = gap ? byQuestion(all, gap) : all;
  const msgs = plain ? read : forAi(read);
  if (signal?.aborted) throw new Error(t('err.stopped'));
  if (read.length && !msgs.length) throw new Error(t('sum.allSkipped')); // not "no messages": there were
  if (!msgs.length) return undefined;
  const { text, sources } = transcript([{ id: chatId, title, msgs }], !!cite), rules = DAYS + (cite ? CITE : '');
  const found = { count: msgs.length, sources, from: cacheFrom ? t('sum.cacheFrom', { when: when(String(cacheFrom)) }) : when(msgs[0].id), parts: [{ id: chatId, title, msgs }] };
  const prompt = `${today()} Messages: ${msgs.length}, from ${when(msgs[0].id)} to ${when(msgs.at(-1)!.id)}\n${text}`
    + (plain || session ? '' : await jiraBrief(msgs.map(m => m.text))); // an agent (session) was given the chats, not the user's Jira
  if (question) return { ...found, ...asked(question, prompt, history, rules) };
  return { ...found, prompt, system: summarize('a work conversation for the user', rules, cite) };
}
// During a call the chats page waits unloaded, and without a network it may load for long; what is read next says so when it stays so
export const pageBack = (signal?: AbortSignal) =>
  Promise.race([chatsBack().catch(() => {}), new Promise<void>(r => { signal?.addEventListener('abort', () => r(), { once: true }); })]);
// A channel: its posts with their threads, and the older ones nobody answered (channelSummary.ts); never read on the screen
async function channelRequest(id: string, title: string, { since = 0, signal, plain: open, session, cite }: Range, question?: string, history?: Talk[]): Promise<Found | undefined> {
  const plain = !!open && !session;
  if (!plain) notToAi(title, id);
  const got = await channelPosts(id, title, since, plain);
  if (signal?.aborted) throw new Error(t('err.stopped'));
  if (!got) return undefined;
  const { parts, old, of } = got, msgs = parts.flatMap(p => p.msgs), day = new Date(got.from).toLocaleDateString(i18n.current().locale, { day: '2-digit', month: '2-digit' });
  const { text, sources } = transcript([...parts, ...old], !!cite), rules = DAYS + (cite ? CITE : '');
  const found = { count: msgs.length, sources, from: got.short ? t('sum.cacheFrom', { when: day }) : day, posts: { read: parts.length, of, cut: got.cut }, settled: got.settled,
    parts: [{ id, title, msgs: [...msgs].sort((a, b) => Number(a.id) - Number(b.id)), threads: parts.map(p => p.msgs) }], postOf: new Map(parts.flatMap(p => p.msgs.map(m => [m, p.post] as const))) };
  const prompt = `${today()} Posts: ${parts.length < of ? `the latest ${parts.length} of ${of}` : of}, messages: ${msgs.length}\n${text}`
    + (plain || session ? '' : await jiraBrief([...parts, ...old].flatMap(p => p.msgs.map(m => m.text))));
  if (question) return { ...found, ...asked(question, prompt, history, rules) };
  const older = old.length ? `The posts headed "${OLDER}" are for the section "${t('sum.open')}" alone, and only those that ask for something and still wait for it. ` : '';
  return { ...found, prompt, system: summarize('a channel of the user\'s work Teams for them, its posts each with its replies', older + rules, cite) };
}

// Several chats in one request, a block each, headed by its name (chatLine). Read on screen, Teams marks the chats it reads as read;
// with keepUnread, unread ones go in by their chat-list preview only and stay unread.
type Picked = Pick<teams.Chat, 'id' | 'title'> & Partial<Pick<teams.Chat, 'unread' | 'preview' | 'type' | 'lastMine' | 'lastAuthor' | 'lastFrom'>>;
async function chatsRequest(list: Picked[], { n = 150, signal, keepUnread, plain: open, session, gap, local, cite, ...period }: Range & { keepUnread?: boolean }, question?: string, history?: Talk[]): Promise<Found | undefined> {
  const plain = open && !session;
  if (!plain) list = list.filter(c => !aiSkipped(c.title, c.id));
  // read on screen, the page is held for all the chats and the user's chat comes back after; from Teams' local data nothing opens
  const held = store.state() !== 'ok';
  if (local && held) throw new Error('Teams\' local data is off: nothing is read on screen');
  const load = async () => {
    const out: digest.Part[] = [];
    for (const c of list) { // ponytail: 150 messages a chat, raise for busier chats
      if (signal?.aborted) break;
      if (keepUnread && c.unread) { // its preview, unless a "Not to AI" person wrote it
        if (plain || !lastHidden({ ...c, type: c.type ?? 'group', preview: c.preview ?? '' })) out.push({ id: c.id, title: c.title, msgs: [], preview: c.preview ?? '' });
        continue;
      }
      const { msgs: all } = await readHistory(c, Math.min(n, 150), { ...period, signal, held, local, veil: t('veil.reading', { title: c.title }) }).catch(e => {
        throw (e as { switched?: boolean }).switched ? new Error(t('err.chatSwitched')) : e;
      });
      const read = gap ? byQuestion(all, gap) : all, msgs = plain ? read : forAi(read);
      if (msgs.length) out.push({ id: c.id, title: c.title, msgs }); // all of them from skipped people: no block with no messages
    }
    return out;
  };
  const parts = held ? await inChat(undefined, load) : await load();
  if (signal?.aborted) throw new Error(t('err.stopped'));
  if (!parts.length) return undefined;
  const { text, sources } = transcript(parts, !!cite), rules = DAYS + (cite ? CITE : ''), found = { count: parts.length, from: '', parts, sources };
  const prompt = `${today()}\n${text}`
    + (plain || session ? '' : await jiraBrief(parts.flatMap(p => (p.msgs.length ? p.msgs.map(m => m.text) : [p.preview ?? '']))));
  if (question) return { ...found, ...asked(question, prompt, history, rules) };
  return { ...found, prompt,
    system: 'You summarize several of the user\'s work chats; "Me" in the transcripts is the user. '
      + `Write in ${i18n.current().name}. For each chat worth a mention: its name on its own line, then 1–4 points starting with "• "; `
      + `skip chats with nothing of substance. End with the section "${t('sum.onMe')}": what others expect from the user across all chats; `
      + `skip it when there is nothing. No Markdown: no asterisks, hashes or backticks. ${HOW}${rules}${FENCED}` };
}

// What the summary window asks about: '*' every chat with a message today, '!' the unread chats
// ("what did I miss"), '+' the chats the user picked, '?' every chat and channel (a question alone: askAll.ts), otherwise one chat.
// plain: the summary without AI; local: never the screen (the morning card's, Range)
// history: the talk so far in the summary tab, for a follow-up question; code: Claude Code answers with the project's code; cite: Range's
type Ask = { chats?: Picked[]; question?: string; plain?: boolean; session?: boolean; local?: boolean; history?: Talk[]; code?: boolean; cite?: boolean; channel?: boolean };
export const NONE: Record<string, string> = { '*': 'sum.noneToday', '!': 'sum.noneMissed' };
export async function windowRequest(chatId: string, title: string, period: string, { chats = [], question, plain, session, local, history, cite, channel: said }: Ask, signal?: AbortSignal) {
  const channel = said || chatId.endsWith('@thread.tacv2'); // an older one's id looks like an old group's: the page, or Teams' data, tells them apart
  if (channel) await pageBack(signal);
  const all = (await serial(store.readChats)).filter(c => c.type !== 'self');
  // today's chats show a clock time ("16:33"), older ones a date; ponytail: 15 chats, raise for busier days
  if (chatId === '*') return chatsRequest(all.filter(c => /^\d{1,2}:\d{2}/.test(c.time)).slice(0, 15), { since: new Date().setHours(0, 0, 0, 0), signal, plain, session, cite, keepUnread: true }, question, history);
  if (chatId === '!') return chatsRequest(all.filter(c => c.unread).slice(0, 10), { n: 100, afterMine: true, signal, plain, session, cite, local }, question, history);
  // the chats and their names as Teams has them, not as the page said: "Not to AI" goes by the real name
  // and an AI gets no chat whose name is not known while that list has any (aiSkipped of no name)
  const real = (id: string) => all.find(c => c.id === id), toAi = !plain || !!session;
  if (chatId === '+') return chatsRequest(chats.slice(0, 10).map((c): Picked => real(c.id) ?? c).filter(c => !toAi || real(c.id) || !aiSkipped('', c.id)), { ...range(period), signal, plain, session, cite }, question, history);
  const place = real(chatId) ? '' : await store.place(chatId);
  if (channel && !place) throw Object.assign(new Error(t('err.channelNoData')), { status: 503 });
  if (place) return channelRequest(chatId, place, { ...range(period), signal, plain, session, cite }, question, history);
  if (toAi && !real(chatId)) notToAi('', chatId);
  return summaryRequest(chatId, real(chatId)?.title ?? title, { ...range(period), signal, plain, session, cite }, question, history);
}
export const windowAnswer = (chatId: string, title: string, period: string, ask: Ask, signal?: AbortSignal): Promise<Summary> =>
  working(ask.code ? t('summary.askingCode', { title }) : ask.plain ? t('summary.reading', { title }) : chatId === '*' ? t('busy.digest') : chatId === '?' ? t('busy.all') : t('busy.summary', { title }), async () => {
    if (settings.aiOff && !ask.plain) throw Object.assign(new Error(t('toast.aiOff')), { status: 403 }); // before reading: reading marks chats read
    // no AI ready (askFrom): an extract is no answer, and in the talk it would go to the AI with the next question, the «Не в ШІ» chats' words too
    if (ask.question && ask.plain && chatId !== '?') throw new Error(t('toast.aiMissing'));
    if (chatId === '?') {
      if (ask.plain || !ask.question) throw new Error(t('summary.allNoAi')); // the page shows the question alone, and with an AI alone
      return askAll(ask.question, ask.history, signal);
    }
    if (ask.code && ask.question && chatId.length > 1) return codeAnswer(chatId, title, period, ask.question, ask.history ?? [], signal);
    const req = await windowRequest(chatId, title, period, { ...ask, cite: !ask.plain && !ask.session }, signal); // an agent (session) gets the text alone
    if (!req) return { text: t(NONE[chatId] ?? 'sum.none'), count: 0, from: '' };
    const marks = chatId.length > 1 ? marksOf(req.parts.flatMap(p => p.msgs)) : undefined;
    const about = { count: req.count, from: req.from, marks, ...(req.posts ? { posts: req.posts } : {}) };
    if (ask.plain) return { ...await plainSummary(req.parts, chatId.length === 1, req.postOf), ...about };
    const own = !ask.question && !ask.session && chatId.length > 1; // one chat's or channel's summary, for the user: its decisions are kept
    if (own) await decisions(); // filled before the summary this one replaces is gone
    const kept = own ? keptFor(chatId) : [];
    const said = await askAi(withKept(req, kept), 'summaryModel', signal), { answer, over } = kept.length ? replacedIn(said) : { answer: said, over: [] };
    const { text, refs, unknown } = cited(answer, req.sources), n = linked(text, refs);
    if (!ask.session) log(`summary sources: ${n.points} points, ${n.linked} with a link, ${unknown} unknown numbers`);
    const decided = own ? decidedIn(text, refs) : [];
    if (own) keep(chatId, req.parts[0]!.title, decided.map((p, i) => ({ ...p, over: decided.length === over.length ? over[i] : [] })), kept); // not the same points once the links are out: which one changed what is not known
    return { ...(ask.question || chatId.length === 1 ? { text, refs } : aged(text, refs, t('sum.open'), { others: ['sum.main', 'sum.decided', 'sum.onMe'].map(k => t(k)), settled: req.settled })), ...about };
  });
// The summary without AI (digest.ts): the user's name, from the self-chat's title, finds their mentions. A line has its message's link, with no
// author: it names them.
async function plainSummary(parts: digest.Part[], several: boolean, postOf?: Map<Message, string>) {
  const chats = await serial(store.readChats);
  for (const p of parts) p.direct = chats.find(c => c.id === p.id)?.type === 'direct';
  const chatOf = new Map(parts.flatMap(p => p.msgs.map(m => [m, p.id] as const))), sources: Source[] = [];
  const { text, refs } = cited(digest.text(parts, { me: chats.find(c => c.type === 'self')?.title ?? '', when, several,
    mark: m => { const post = postOf?.get(m); return ` [m${sources.push({ chat: chatOf.get(m)!, mid: m.id, ...(post ? { post } : {}) })}]`; } }), sources);
  return { text, refs };
}
// The window sends what the user picked: strings only, at most 10 chats. Without AI the summary is always the plain one.
// The talk: the last 10 questions and answers at most, strings only.
export const askFrom = (a: unknown): Ask => {
  const { chats, question, plain, history, code, channel } = (a ?? {}) as { chats?: unknown; question?: unknown; plain?: unknown; history?: unknown; code?: unknown; channel?: unknown };
  const q = typeof question === 'string' && question.trim() ? question.trim().slice(0, 500) : undefined, p = plain === true || !aiReady();
  return { chats: Array.isArray(chats) ? chats.slice(0, 10).map(c => ({ id: String(c?.id), title: String(c?.title) })) : [], question: q, plain: p,
    history: Array.isArray(history) ? history.slice(-10).map(x => ({ q: String(x?.q ?? '').slice(0, 2000), a: String(x?.a ?? '').slice(0, 2000) })) : [],
    channel: channel === true, code: code === true && !!q && !p }; // «дивитись код»: a question, with AI
};
// «★ Сорочине гніздо»: the issue keys, files and links of the last 7 days in every chat and meeting, the user's own and the
// self-chat too, from Teams' local data only: null without it — the screen is never read for it (every chat would become read).
// Not kept, never to the AI; the log has counts only.
export async function nest(): Promise<NestItem[] | null> {
  await chatsBack(); // during a call the chats page waits unloaded
  const got = await store.allSince(range('d7').since!);
  if (!got) return null;
  const items = digest.nest(got.parts, settings.jiraUrl);
  log(`nest: ${got.parts.length} chats, ${items.length} items, ${got.skipped} not read`);
  return items;
}
// The morning card «while you were away», once a day at the time set (the guide offers 09:00) or soon after: '!', the unread
// chats each since the user's last message, by rules (digest.ts), no AI, no tokens. Only from Teams' local data, which marks
// nothing read (local: a store gone off mid-run fails the run, nothing is opened) — not known yet or off, or the page under
// 3 minutes old, it waits and the day is not marked; nothing missed on a page under 10 minutes old is tried again in 5
// minutes. Not in a call, while the user is in Teams' window (they see the chats there), in quiet(), over a full-screen app,
// or with the computer left (the card waits for their return). Nothing missed, no card; a failed one again in 15 minutes,
// 3 times at most.
let digestRetry = 0, digestTries = 0;
setInterval(() => {
  const now = new Date();
  if (!digest.morningDue({ at: settings.digestAt, now, done: state.digestDay, retryAt: digestRetry, storeOk: store.state() === 'ok', pageAge: pageAge(),
    free: () => status === 'ready' && !teamsWin.isFocused() && !quiet() && !screenBusy() && powerMonitor.getSystemIdleState(60) === 'active' })) return;
  state.digestDay = now.toDateString(); // marked before the run: the timer comes round again while it reads
  saveState();
  windowAnswer('!', t('summary.missed'), '', { plain: true, local: true }).then(got => {
    const r = { ...got, at: Date.now() };
    digestTries = 0;
    if (digest.morningAgain(r.count, pageAge())) { state.digestDay = ''; digestRetry = Date.now() + 5 * 60_000; saveState(); log('morning: 0 chats on a new page, again in 5 min'); return; }
    remember('!', r);
    log(`morning: ${r.count} chats`);
    if (r.count) toast({ title: t('toast.morning', { n: r.count }), message: digest.chatHeads(r.text), full: true, tone: 'accent', long: true,
      click: () => { log('morning: opened'); showSummary('!', r); } });
  }).catch(e => {
    log('morning:', errorText(e));
    if (++digestTries < 3) { state.digestDay = ''; digestRetry = Date.now() + 15 * 60_000; saveState(); } else digestTries = 0;
  });
}, 30_000);

// Period from the summary window: "d<days>" since midnight that many days back (d0 = today), "n<count>" last messages,
// "me" after the user's own last message, "q" by question: the talk the newest message belongs to, back to a pause over 2 hours.
export function range(period: string): Range {
  const [kind, value] = [period[0], Number(period.slice(1))];
  if (period === 'me') return { afterMine: true };
  if (period === 'q') return { n: 100, gap: 2 * 3_600_000 };
  if (kind === 'n') return { n: Math.min(Math.max(value || 100, 10), 500) };
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (value || 0));
  return { since: since.getTime() };
}
