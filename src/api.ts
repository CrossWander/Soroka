// Local API for Claude sessions (tb.mts); requests and answers signed with token.txt
import http from 'node:http';
import crypto from 'node:crypto';
import * as teams from './teams';
import * as teamsSend from './teamsSend';
import { sendTo } from './sendDirect';
import * as store from './store';
import { TOKEN, data, log, errorText, serial, settings, state, saveState, type Draft } from './base';
import { aiSkipped, skippedAuthor, lastHidden, wanted, notToAi, forAi } from './filters';
import { t, current } from './i18n';
import { inChat, readHistory, openInTeams } from './teamsWindow';
import { status, chatsBack } from './pageLoad';
import { withLabel, addDraft, agentCard, sendDraft, sendFailed, failedCard } from './drafts';
import { windowAnswer } from './summary';
import { toast, confirmSend } from './toast';
import { callsOn, dayOf } from './callTimes';
import { agentRefused } from './agentAccess';
import * as asks from './asks';
import { allowedFor, takeSlot, revoke } from './autoSend';
import type { DraftAnswer } from './mcp';
import { chatKey, fromPostKey, postKey } from './channelPost';
import { postNews, readChannels, readPost } from './channelRead';
import { findTalks } from './chatSearch';
import { given, firstGiven, readBy, sinceFor, isHanded, newer, NEWS } from './later';
import { lookAt } from './agentFiles';
import { asShown, oneLine } from './agentText';
import { quoteBy, quoteLine } from './quotes';
import type { Quote } from './shared/drafts';
import { fileLine } from './shared/files';

// The token itself never travels: a program that took the port first (another user of this computer) would get it.
// tb.mts signs each request (method, path, time, a one-time nonce, its body's hash) with HMAC-SHA256 under the token; Soroka signs its
// answer to that nonce, so tb.mts shows nothing a stand-in on the port made up. GET /ping comes before every request: with nothing in it,
// answered by Soroka alone, so a stand-in never sees the words of the request after it.
const sign = (...parts: string[]) => crypto.createHmac('sha256', TOKEN).update(parts.join('\n')).digest('hex');
const answering = new WeakMap<http.ServerResponse, string>(); // the request's nonce, which the answer is signed to
const json = (res: http.ServerResponse, code: number, body: unknown) => {
  const text = JSON.stringify(body), nonce = answering.get(res);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8',
    ...(nonce ? { 'x-sig': sign(nonce, String(code), crypto.createHash('sha256').update(text).digest('hex')) } : {}) });
  res.end(text);
};
// The raw body and the hash of all of it, which the signature covers. A message, not a file: past 64 KB the rest is read and dropped, and the
// answer says why
const MOST = 64 * 1024;
const bodyOf = (req: http.IncomingMessage) => new Promise<{ text: string; hash: string; big: boolean }>((ok, no) => {
  const hash = crypto.createHash('sha256'); let parts: Buffer[] = [], size = 0;
  req.on('error', no);
  req.on('data', (x: Buffer) => { hash.update(x); size += x.length; if (size > MOST) parts = []; else parts.push(x); });
  req.on('end', () => ok({ text: Buffer.concat(parts).toString('utf8'), hash: hash.digest('hex'), big: size > MOST }));
});
const parsed = (text: string) => { try { return JSON.parse(text || '{}') ?? {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); } };
const need = (ok: unknown, what: string) => { if (!ok) throw Object.assign(new Error(`${what} required`), { status: 400 }); };
// The chat an agent reads: the newest of a title, in all chats, not only the drawn; the others of that very title are named to it by their keys,
// or a look-alike group stands in for the real chat and nobody hears. None on «Не в ШІ», nor the user's own notes, which may hold
// passwords (chatSearch.ts leaves them out too)
async function toRead(part: string) {
  const chats = await serial(store.readChats), c = teams.findChat(part, chats);
  notToAi(c.title, c.id);
  if (c.type === 'self') throw Object.assign(new Error('the user\'s chat with themselves is not given to AI: it may hold passwords. Ask the user to paste what you need'), { status: 403 });
  const others = part === c.title ? chats.filter(x => x.title === c.title && x.id !== c.id).slice(0, 5).map(x => `${chatKey(x.id)} (last message ${x.time})`) : [];
  return { c, ...(others.length ? { others } : {}) };
}
// The chat an agent writes into. to: its whole title and kind; alike: which one it is when others have its title, or have the agent's words in theirs
// («Савич» finds the group titled so, not «Олександр Савич»). Both for the user, on what asks them
async function findOne(part: string) {
  const chats = await serial(store.readChats), c = teams.findChat(part, chats, true), n = chats.filter(x => x.title === c.title).length;
  const near = part === c.title ? chats.filter(x => x.title !== c.title && x.title.includes(part)).slice(0, 3).map(x => `«${x.title}»`) : [];
  return { c, to: c.type === 'self' ? c.title : t(c.type === 'direct' ? 'agent.toOne' : 'agent.toMany', { title: c.title }),
    alike: n > 1 ? t('agent.sameTitle', { n: String(n), time: c.time }) : near.length ? t('agent.nearTitle', { titles: near.join(', ') }) : undefined };
}
// of a person on «Не в ШІ»; the user's own is not, whatever part of their name the list has (as filters.ts forAi)
const hiddenQuote = (q: Quote) => !q.mine && skippedAuthor(q.who, q.from);
// The message an agent's reply quotes, by its number (GET /messages, chat.md); one of a person on «Не в ШІ» is not named to it: as none
async function quoteFor(chatId: string, of: unknown) {
  const q = await quoteBy(chatId, String(of).replace(/^#/, ''));
  if (q && !hiddenQuote(q)) return q;
  throw Object.assign(new Error('no message with this number in the chat: take it from read_chat, or send without a quote'), { status: 404 });
}
// The request's nonce when it is signed, fresh (30 s) and not seen before (a request cannot be played again), else ''. None from before this
// start: one caught while Soroka was not running would be new to the nonces of this run.
// The request from this computer's programs only, checked before: no browser page (it sends an Origin) and no other host
// name pointed at 127.0.0.1 (a site's own DNS name, to reach the API through the user's browser).
const nonces = new Map<string, number>();
let started = 0;
function signedBy(req: http.IncomingMessage, hash: string) {
  const [nonce, ts, sig] = ['x-nonce', 'x-ts', 'x-sig'].map(h => String(req.headers[h] ?? '')), now = Date.now();
  for (const [n, at] of nonces) if (now - at > 60_000) nonces.delete(n);
  if (!/^[0-9a-f]{32}$/.test(nonce) || nonces.has(nonce) || !(Math.abs(now - Number(ts)) < 30_000) || Number(ts) < started) return '';
  const want = sign(req.method ?? '', req.url ?? '', ts, nonce, hash);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return ''; // constant time
  nonces.set(nonce, now);
  return nonce;
}

// What was written there after the agent got it, on its card (later.ts); no local data: Send still looks
async function news(d: Pick<Draft, 'chatId' | 'post'>, since: number): Promise<{ since: number; later?: Draft['later'] }> {
  const got = await newer(d, since).catch(() => null);
  if (got?.length) log(`draft: ${got.length} new in its chat since the agent got it`);
  return { since, ...(got?.length ? { later: got } : {}) };
}
// The news as the agent gets it, without the words of those on «Не в ШІ» (hidden: there are some); told of all, it is no news to it the next time.
// more: the list is full, others may have come before it: the agent reads the chat again, and only that makes them no news (later.ts readBy)
function tell(key: string, later: Draft['later']) {
  if (!later) return { hidden: false };
  const seen = later.filter(m => m.mine || !skippedAuthor(m.who, m.from)).map(({ from: _, ...m }) => m), hidden = seen.length < later.length, more = later.length >= NEWS;
  if (!hidden && !more) given(key, later.at(-1)!.at);
  return { hidden, later: seen, ...(more ? { more } : {}) };
}
// Sent once the user says yes on a card (confirmSend); failed after that, the user gets a card about it and the agent the error
const UNCONFIRMED = { error: 'not sent: the user did not confirm it' };
const confirmed = <T>({ c, to, alike }: Awaited<ReturnType<typeof findOne>>, text: string, send: () => Promise<T>) => // the card's heading may be cut: whole, and which one, over the text
  confirmSend(c.title, `${[to, alike].filter(Boolean).join('\n')}\n\n${text}`, send).catch(e => { failedCard(c, e); throw e; });
// An agent's reply (POST /draft): an answer card the user sends. Told to send (send), it asks the user at once, never sends by itself: the word
// is the agent's, and a message it read may have put it there (the scan of 2026-12-30; it went at once into what was handed over before).
// Into a chat or post handed over with «↗» the question comes in the agent's own session (sendQuestion), when its program can show one
// (asks); that yes comes back through the agent's program, so for any other chat, and for files, which are more than a text, the user is
// asked on Soroka's own card. And never past what came there meanwhile: the agent gets that instead of a card and says whether the
// reply is still needed (2026-12-24). Words of someone kept from the AI it cannot weigh: then a card, for the user.
// key: the chat's or the post's (later.ts).
async function agentReply(d: AgentDraft, key: string, { send, asks, where }: { send: boolean; asks: boolean; where: string }): Promise<DraftAnswer> {
  const { hidden, ...told } = tell(key, d.later);
  if (!send) return { draft: card(d), ...told };
  if (d.later && !hidden) { log('draft: told to send, held: the agent is told what is new'); return told; }
  if (!d.later && asks && !d.files && isHanded(key)) return sendQuestion(d, key, where);
  const why = hidden ? 'hidden' : unasked(d);
  log(`draft: told to send, a card asks: ${why}`);
  return { draft: card(d), why, ...told };
}
type AgentDraft = Parameters<typeof addDraft>[0] & { since: number };
const unasked = (d: AgentDraft) => (d.files ? 'files' : 'leave');
async function sendTold(d: AgentDraft, key: string): Promise<DraftAnswer> {
  const n = addDraft(d);
  try { await sendDraft(n, d.text, !!d.quote, false, true); return { sent: true }; }
  catch (e) {
    const { held, later } = e as { held?: boolean; later?: Draft['later'] };
    if (!held) return notSent(n, d, key, e); // sendDraft's own card has said it
    agentCard(n); // something came between the question and the yes: the card waits with it, the agent hears of it
    const { hidden, ...told } = tell(key, later);
    return { draft: n, ...(hidden ? { why: 'hidden' } : {}), ...told };
  }
}
// not confirmed: the message, once Teams' data has it, is news to the agent's next try (sinceFor alone would be then)
function notSent(n: string, d: AgentDraft, key: string, e: unknown): DraftAnswer {
  const unsure = !!(e as { unsure?: boolean }).unsure;
  if (unsure) firstGiven(key, d.since);
  return { draft: n, why: unsure ? 'unsure' : 'failed', error: errorText(e) };
}
const card = (d: AgentDraft) => { const n = addDraft(d); agentCard(n); return n; };
// The user's yes in the agent's own session (2026-12-27: «может можно давать разрешение сразу из чата?»): Soroka gives `--mcp` the
// question, whole text and all, and keeps what it is about; the answer (POST /draft-answer) brings only its id and yes or no, so
// what was shown is what goes. The client draws it and takes the click (mcpStdio.ts askUser), not the agent's tools. Not answered in
// 10 minutes (its session closed, the user away) it becomes a card, and a yes after that sends nothing.
// ponytail: in memory, a restart of Soroka within them drops it; the agent has the text
const questions = new Map<string, { d: AgentDraft; key: string; late: NodeJS.Timeout }>();
function sendQuestion(d: AgentDraft, key: string, where: string): DraftAnswer {
  const id = crypto.randomUUID();
  questions.set(id, { d, key, late: setTimeout(() => void answered(id, 'cancel'), 10 * 60_000) });
  log('draft: told to send, the user is asked in the agent\'s session');
  return { ask: { id, message: `${t('agent.sendAsk', { where })}\n\n${withLabel(d.text)}` } };
}
async function answered(id: unknown, answer: unknown): Promise<DraftAnswer> {
  const q = questions.get(String(id));
  if (!q) throw Object.assign(new Error(t('err.agentAskGone')), { status: 404 });
  questions.delete(String(id)); clearTimeout(q.late);
  log(`draft: asked in the agent's session: ${answer === 'accept' ? 'send' : answer === 'decline' ? 'declined, a card' : 'not answered, a card'}`);
  if (answer === 'accept') return sendTold(q.d, q.key);
  return answer === 'decline' ? { draft: addDraft(q.d), why: 'declined' } : { draft: card(q.d), why: unasked(q.d) };
}

// GET /drafts: these fields alone, so whatever else a card holds, or comes to hold, stays in Soroka: its chat's messages, quote, files, what an
// agent's question has seen. What Soroka prepared by itself (take) is for the user: no agent reads its text. Of a chat on «Не в ШІ», by its name now or when the card came, the agent's own words and no others
function draftOf(d: Draft, title = d.title) {
  const { status, project, at, error } = d, hidden = !!d.take || ((aiSkipped(title, d.chatId) || aiSkipped(d.title, d.chatId)) && !(d.from === 'ai' && !d.kept));
  return { status, title, text: hidden ? '' : d.text, ...(project ? { project } : {}), at, ...(error ? { error } : {}) };
}

export function startApi() {
  const PORT = Number(process.env.PORT ?? 8765);
  started = Date.now();
  http.createServer(async (req, res) => {
    try {
      if (req.headers.origin || ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host ?? '')) return json(res, 403, { error: 'local programs only' });
      const raw = await bodyOf(req), nonce = signedBy(req, raw.hash);
      if (!nonce) return json(res, 401, { error: 'not signed with token.txt' });
      answering.set(res, nonce);
      if (raw.big) throw Object.assign(new Error('body too large'), { status: 413 });
      if (req.url === '/ping') return json(res, 200, {});
      // asked through `Soroka.exe --mcp` (?via=mcp, under the signature) while «Доступ агентів» is off: refused, every route
      if (agentRefused(req.url ?? '', settings.agentAccess)) return json(res, 403, { error: t('err.agentAccessOff') });
      if (settings.aiOff) return json(res, 403, { error: t('toast.aiOff') }); // "Do not use AI": AI sessions get nothing from Teams either
      const url = new URL(req.url ?? '/', 'http://x');
      const route = `${req.method} ${url.pathname}`, body = parsed(raw.text);
      // the caller gone before its answer (`--mcp` cuts a call at 60 s): the reading and the AI stop, not run for nobody (2026-12-16)
      const gone = new AbortController();
      res.on('close', () => { if (!res.writableFinished) gone.abort(); });
      // the call window's times (calls.ts): Soroka's own, so neither Teams nor the chats page during a call is woken for
      // them; a call on the "Not to AI" list keeps its times, not its name
      if (route === 'GET /calls') {
        const day = url.searchParams.get('day') ?? dayOf(Date.now());
        need(/^\d{4}-\d{2}-\d{2}$/.test(day), 'day as YYYY-MM-DD');
        return json(res, 200, callsOn(state.calls, day).map(c => (aiSkipped(c.title) ? { ...c, title: '' } : c)));
      }
      if (route === 'POST /answers') { // an agent's questions and the answers so far; never loads the chats during a call (asks.ts)
        const { q, project } = body;
        need(typeof project === 'string' && project, 'project');
        return json(res, 200, { questions: await asks.answers(q === undefined || q === '' ? undefined : String(q), project) });
      }
      if (route === 'GET /post-news') { // asked for hours (mcpStdio.ts watchPost): never loads the chats during a call, the news comes after it
        const post = url.searchParams.get('post');
        need(post, 'post');
        if (status === 'login') return json(res, 503, { error: 'teams is not ready: login' }); // it may stay so for hours: the command ends and says why
        const ms = (name: string) => Number(url.searchParams.get(name)) || undefined;
        return json(res, 200, status === 'ready' ? await postNews(post!, { since: ms('since'), told: ms('told') }) : { channel: '', total: 0, messages: [] });
      }
      // the user's answer to a question in the agent's session (sendQuestion), from `Soroka.exe --mcp`; Teams not there: the card made says so
      if (route === 'POST /draft-answer') {
        const { ask, answer } = body;
        return json(res, 200, await answered(ask, answer));
      }
      await chatsBack().catch(() => {}); // during a call the chats load for the session
      if (status !== 'ready') return json(res, 503, { error: `teams is not ready: ${status}` });
      // a Claude session is AI too: the chats on the "Not to AI" list come without their messages
      // the chats on the "Not to AI" list, and the messages of the people on it, come without their text
      // nor do the user's own notes
      const hide = ({ lastFrom, ...c }: teams.Chat) => (c.type === 'self' || aiSkipped(c.title, c.id) || lastHidden({ ...c, lastFrom }) ? { ...c, preview: '', lastText: '' } : c);
      if (route === 'GET /chats') return json(res, 200, (await serial(store.readChats)).map(hide));
      if (route === 'GET /unread') return json(res, 200, (await serial(store.readChats)).filter(wanted).map(hide));
      if (route === 'GET /drafts') {
        const now = new Map((await serial(store.readChats)).map(c => [c.id, c.title]));
        return json(res, 200, Object.fromEntries(Object.entries(state.drafts).map(([n, d]) => [n, draftOf(d, now.get(d.chatId))])));
      }
      if (route === 'POST /notify') { // a Claude session tells the user something without opening anything
        const { title, message } = body;
        need(title?.trim(), 'title');
        toast({ title, message: message ?? '', long: true });
        return json(res, 200, { shown: true });
      }
      if (route === 'GET /messages') {
        const part = url.searchParams.get('chat');
        need(part, 'chat');
        const n = Math.min(Number(url.searchParams.get('n') ?? 20), 500);
        const { c, others } = await toRead(part!);
        const at = Date.now(), messages = forAi((await readHistory(c, n, { signal: gone.signal })).msgs).map(({ from: _, ...m }) => m);
        await readBy(c.id, { chatId: c.id }, at); // what is written after this is news to the agent's reply (later.ts)
        return json(res, 200, { chat: c.title, others, messages });
      }
      if (route === 'GET /summary') { // the same summary the app's window shows
        const part = url.searchParams.get('chat');
        need(part, 'chat');
        const { c, others } = await toRead(part!); // the plain summary skips «Не в ШІ» for the window, but here it goes to an AI session
        const at = Date.now(), r = await windowAnswer(c.id, c.title, `n${Number(url.searchParams.get('n') ?? 100)}`, { plain: url.searchParams.has('plain'), session: true }, gone.signal); // plain: no tokens
        await readBy(c.id, { chatId: c.id }, at);
        return json(res, 200, { chat: c.title, others, summary: r.text, count: r.count });
      }
      // the channels for an agent (channelRead.ts): posts by a channel, words and days, or the channels alone; one post with its replies
      // the talks of all the chats that have certain words (chatSearch.ts)
      if (route === 'GET /posts' || route === 'GET /post' || route === 'GET /search') {
        const q = (name: string) => url.searchParams.get(name) || undefined, most = (dflt: number, max: number, name = 'n') => Math.min(max, Math.max(1, Math.floor(Number(q(name))) || dflt));
        const days = Number(q('days')) >= 1 ? Math.floor(Number(q('days'))) : undefined;
        if (route === 'GET /posts') return json(res, 200, await readChannels({ channel: q('channel'), query: q('query'), days, n: most(20, 50) }));
        if (route === 'GET /search') {
          need(q('query'), 'query');
          return json(res, 200, await findTalks({ query: q('query')!, days, chat: q('chat'), n: most(10, 30), around: most(5, 20, 'around') }));
        }
        need(q('post'), 'post');
        return json(res, 200, await readPost(q('post')!, most(50, 200)));
      }
      if (route === 'POST /send') { // goes out once the user confirms it in the app's card (confirmSend)
        const { chat } = body, text = typeof body.text === 'string' ? asShown(body.text) : '';
        need(typeof chat === 'string' && text, 'chat and text');
        const one = await findOne(chat), { c } = one;
        if (!(await confirmed(one, withLabel(text), () => sendTo(c, withLabel(text))))) return json(res, 403, UNCONFIRMED);
        return json(res, 200, { chat: c.title, sent: withLabel(text) });
      }
      if (route === 'POST /draft') { // an agent's reply: a card the user sends or rejects, or sent as agentReply and the leave allow
        const { chat, project, agent, send, asks: canAsk, files: paths, quote: of } = body; // from tb.mts and from `Soroka.exe --mcp` (mcpStdio.ts, draft_reply)
        const text = typeof body.text === 'string' ? asShown(body.text) : '', note = oneLine(body.note); // the note stands beside the chat's name, never in its place
        need(typeof chat === 'string' && (text || paths), 'chat and text');
        const files = paths === undefined ? undefined
          : await lookAt(paths, data).catch(e => { log(`draft: files refused:${errorText(e).split(':', 2)[1]}`); throw e; }); // the reason alone, never a path
        if (files) log(`draft: with files: ${files.length}, ${Math.ceil(files.reduce((sum, f) => sum + f.size, 0) / 1024)} KB`);
        const named = typeof project === 'string' && !!project, who = named ? oneLine(project) : 'Claude', how = { send: send === true, asks: canAsk === true };
        // whose leave for the day it may use: the project's by its whole folder, as another folder may have its name; tb.mts's own, which no folder is
        const by = !named ? 'tb.mts' : typeof agent === 'string' && agent.includes('\\') ? agent.toLowerCase() : undefined;
        // a channel post handed over (channelPost.ts): a reply for its thread, never at once (the leave is for one-on-ones)
        const post = fromPostKey(chat);
        if (post) {
          if (files) throw Object.assign(new Error('files do not go into a channel post\'s thread: send the text without them, and tell the user'), { status: 400 });
          const title = await store.place(post.conv);
          if (!title) throw Object.assign(new Error('no channel post matches'), { status: 404 });
          notToAi(title, post.conv);
          const key = postKey(post.conv, post.mid), after = await news({ chatId: post.conv, post: post.mid }, sinceFor(key));
          // whose post it answers and where, whatever the agent's note: it may hold many keys (read_channel), and the user sends by the card
          const about = (await store.thread(post.conv, post.mid))?.find(m => m.id === post.mid), said = [about?.subject, about?.text].filter(Boolean).join(' — ');
          const last = about && said ? `${about.mine ? t('nest.you') : about.author}: ${said.length > 200 ? `${said.slice(0, 200)}…` : said}` : '';
          // the question goes through the agent's program: of one on «Не в ШІ», the name alone; on one line, or a post could pass for the text to send
          const under = last && t('agent.underPost', { said: !about!.mine && skippedAuthor(about!.author, about!.from) ? about!.author : last.replace(/\s+/g, ' ') });
          return json(res, 200, await agentReply({ chatId: post.conv, post: post.mid, title, note, to: t('drafts.thread', { title }), last, text,
            kind: 'request', from: 'ai', project: who, direct: false, ...after }, key, { ...how, where: [t('drafts.thread', { title }), under].filter(Boolean).join('\n') }));
        }
        const { c, to, alike } = await findOne(chat);
        notToAi(c.title, c.id); // an AI session does not get round «Не в ШІ»
        // but where the user let this agent write by itself today (src/autoSend.ts): at once, a card after it says so. An agent asked
        // for a draft only gets a card there too (the review of 2026-12-27); tb.mts has no send
        const direct = c.type === 'direct', quote = of ? await quoteFor(c.id, of) : undefined; // a post's reply stands under it anyway: none there
        const after = await news({ chatId: c.id }, sinceFor(c.id));
        const allowed = by && direct && !files && (how.send || !named) ? allowedFor(state.autoSend, c.id, by, Date.now()) : undefined;
        // the chat moved on since the agent read it: a card to look at, not a message at once
        if (allowed && after.later) log(`auto-send: ${who}'s chat moved on since it read it, a card instead`);
        const leave = after.later ? undefined : allowed;
        const d: AgentDraft = { chatId: c.id, title: c.title, note, to, last: '', text, kind: 'request', preview: c.preview,
          from: 'ai', project: who, agent: by, direct, files, alike, ...(quote && { quote }), ...after };
        if (leave && takeSlot(leave, Date.now())) {
          saveState();
          try { await sendTo(c, withLabel(text), undefined, quote); } catch (e) { // the user sees it too, on a card
            log(`auto-send: ${who}'s message failed, a card`);
            const n = addDraft(d);
            sendFailed(n, e);
            return json(res, 200, notSent(n, d, c.id, e));
          }
          log(`auto-send: ${who} wrote into a chat it has leave for`);
          // what went, before the quote and whole; first: it is the only word of it, and a burst of other cards would drop it
          toast({ title: t('toast.agentSent', { project: who }), message: `${to}\n${text}${quote ? `\n${quoteLine(quote)}` : ''}`, long: true, full: true, first: true, click: () => openInTeams(c.id),
            actions: [{ label: t('act.openTeams'), run: () => openInTeams(c.id) }, { label: t('act.revoke'), run: () => {
              state.autoSend = revoke(state.autoSend, c.id, who); saveState(); log(`auto-send: ${who}'s leave taken back`);
            } }] });
          return json(res, 200, { sent: true });
        }
        if (leave) log(`auto-send: ${who} past 10 an hour, a card instead`);
        return json(res, 200, await agentReply(d, c.id, { ...how, where: [to, alike, quote && t('agent.quotes', { said: `${quote.who}: ${quote.text}` })].filter(Boolean).join('\n') }));
      }
      if (route === 'POST /note') { // an agent's note into «(вы)», sent at once: only the user reads it (asks.ts)
        const { project } = body, text = typeof body.text === 'string' ? asShown(body.text) : '';
        need(text && text.length <= 5000 && typeof project === 'string' && project, 'text (at most 5000) and project');
        await asks.note(text, project);
        return json(res, 200, { noted: true });
      }
      if (route === 'POST /ask') { // an agent's question to a colleague: a card the user sends (asks.ts)
        const { chat, project } = body, question = typeof body.question === 'string' ? asShown(body.question) : '';
        need(typeof chat === 'string' && question && question.length <= 5000 && typeof project === 'string' && project, 'chat, question (at most 5000) and project');
        const { c, to, alike } = await findOne(chat);
        notToAi(c.title, c.id); // an AI session does not get round «Не в ШІ»
        return json(res, 200, { question: asks.ask(c, question, project, to, alike) });
      }
      if (route === 'POST /gif-search') {
        const { query, n } = body;
        need(query?.trim(), 'query');
        return json(res, 200, await serial(() => teamsSend.gifSearch(query.trim(), Math.min(Number(n ?? 6), 20))));
      }
      if (route === 'POST /send-gif') {
        const { chat, src } = body, query = oneLine(body.query), text = typeof body.text === 'string' ? asShown(body.text) : ''; // text: sent in the same message, before the GIF
        need(typeof chat === 'string' && query, 'chat and query');
        const one = await findOne(chat), { c } = one, said = text ? withLabel(text) : undefined;
        const gif = await confirmed(one, `${said ? `${said}\n` : ''}GIF: ${query}`,
          () => inChat(c.id, () => teamsSend.sendGif(c, query, typeof src === 'string' ? src : undefined, said)));
        return gif ? json(res, 200, gif.sent) : json(res, 403, UNCONFIRMED);
      }
      json(res, 404, { error: 'not found' });
    } catch (e) { json(res, (e as { status?: number }).status ?? 500, { error: errorText(e) }); }
  }).on('error', e => { // the port taken: Claude sessions reach that program instead, and tb.mts refuses its answers
    log('api:', e.message);
    toast({ title: t('toast.apiBusy', { port: PORT }), message: t('toast.apiBusyText'), tone: 'error', long: true });
  }).listen(PORT, '127.0.0.1', () => log(`api on 127.0.0.1:${PORT}`));
}
