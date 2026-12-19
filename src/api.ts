// Local API for Claude sessions (tb.mts); requests and answers signed with token.txt
import http from 'node:http';
import crypto from 'node:crypto';
import * as teams from './teams';
import * as teamsSend from './teamsSend';
import * as store from './store';
import { TOKEN, log, errorText, serial, settings, state, saveState, type Draft } from './base';
import { aiSkipped, skippedAuthor, authorOf, skipDraft, wanted, notToAi, forAi } from './filters';
import { t } from './i18n';
import { inChat, readHistory, openInTeams } from './teamsWindow';
import { status, chatsBack } from './pageLoad';
import { showDrafts } from './panel';
import { withLabel, addDraft } from './drafts';
import { windowAnswer } from './summary';
import { toast, confirmSend } from './toast';
import { callsOn, dayOf } from './callTimes';
import { agentRefused } from './agentAccess';
import * as asks from './asks';
import { hideAnswers } from './askAnswers';
import { allowedFor, takeSlot, revoke } from './autoSend';
import { fromPostKey, postKey } from './channelPost';
import { given, sinceFor, newer } from './later';

// The token itself never travels: a program that took the port first (another user of this computer) would get it.
// tb.mts signs each request (method, path, time, a one-time nonce) with HMAC-SHA256 under the token; Soroka signs its
// answer to that nonce, so tb.mts shows nothing a stand-in on the port made up.
const sign = (...parts: string[]) => crypto.createHmac('sha256', TOKEN).update(parts.join('\n')).digest('hex');
const answering = new WeakMap<http.ServerResponse, string>(); // the request's nonce, which the answer is signed to
const json = (res: http.ServerResponse, code: number, body: unknown) => {
  const text = JSON.stringify(body), nonce = answering.get(res);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8',
    ...(nonce ? { 'x-sig': sign(nonce, String(code), crypto.createHash('sha256').update(text).digest('hex')) } : {}) });
  res.end(text);
};
const body = (req: http.IncomingMessage) => new Promise<any>((ok, no) => {
  let b = '', big = false; req.setEncoding('utf8'); req.on('error', no);
  // a message, not a file: past 64 KB the rest is read and dropped, and the answer says why
  req.on('data', x => { if (big) return; b += x; if (b.length > 64 * 1024) { big = true; b = ''; no(Object.assign(new Error('body too large'), { status: 413 })); } });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { no(Object.assign(new Error('bad json'), { status: 400 })); } });
});
const need = (ok: unknown, what: string) => { if (!ok) throw Object.assign(new Error(`${what} required`), { status: 400 }); };
const find = (part: string) => serial(async () => teams.findChat(part, await store.readChats())); // in all chats, not only the drawn
// The request's nonce when it is signed, fresh (30 s) and not seen before (a request cannot be played again), else ''.
// The request from this computer's programs only, checked before: no browser page (it sends an Origin) and no other host
// name pointed at 127.0.0.1 (a site's own DNS name, to reach the API through the user's browser).
const nonces = new Map<string, number>();
function signedBy(req: http.IncomingMessage) {
  const [nonce, ts, sig] = ['x-nonce', 'x-ts', 'x-sig'].map(h => String(req.headers[h] ?? '')), now = Date.now();
  for (const [n, at] of nonces) if (now - at > 60_000) nonces.delete(n);
  if (!/^[0-9a-f]{32}$/.test(nonce) || nonces.has(nonce) || !(Math.abs(now - Number(ts)) < 30_000)) return '';
  const want = sign(req.method ?? '', req.url ?? '', ts, nonce);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return ''; // constant time
  nonces.set(nonce, now);
  return nonce;
}

export function startApi() {
  const PORT = Number(process.env.PORT ?? 8765);
  http.createServer(async (req, res) => {
    try {
      if (req.headers.origin || ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host ?? '')) return json(res, 403, { error: 'local programs only' });
      const nonce = signedBy(req);
      if (!nonce) return json(res, 401, { error: 'not signed with token.txt' });
      answering.set(res, nonce);
      // asked through `Soroka.exe --mcp` (?via=mcp, under the signature) while «Доступ агентів» is off: refused, every route
      if (agentRefused(req.url ?? '', settings.agentAccess)) return json(res, 403, { error: t('err.agentAccessOff') });
      if (settings.aiOff) return json(res, 403, { error: t('toast.aiOff') }); // "Do not use AI": AI sessions get nothing from Teams either
      const url = new URL(req.url ?? '/', 'http://x');
      const route = `${req.method} ${url.pathname}`;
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
        const { q, project } = await body(req);
        need(typeof project === 'string' && project, 'project');
        return json(res, 200, { questions: await asks.answers(q === undefined || q === '' ? undefined : String(q), project) });
      }
      await chatsBack().catch(() => {}); // during a call the chats load for the session
      if (status !== 'ready') return json(res, 503, { error: `teams is not ready: ${status}` });
      // a Claude session is AI too: the chats on the "Not to AI" list come without their messages
      // the chats on the "Not to AI" list, and the messages of the people on it, come without their text
      const hide = (c: teams.Chat) => (aiSkipped(c.title) || skippedAuthor(authorOf(c)) ? { ...c, preview: '', lastText: '' } : c);
      // an agent's question: its answers by «Не в ШІ» as now (askAnswers.ts hideAnswers)
      const hideAsk = (d: Draft) => (d.ask?.answers ? { ask: { ...d.ask, answers: hideAnswers(d.ask.answers, who => aiSkipped(d.title) || skippedAuthor(who)) } } : {});
      const hideDraft = ({ context, ...d }: Draft) => (aiSkipped(d.title) ? { ...d, ...hideAsk(d), last: '', preview: '', msgs: [], later: [] } : { ...d, ...hideAsk(d), last: skipDraft(d) ? '' : d.last,
        preview: skippedAuthor(authorOf({ type: 'group', preview: d.preview ?? '' })) ? '' : d.preview, msgs: d.msgs?.filter(m => !skippedAuthor(m.who ?? '')),
        later: d.later?.filter(m => m.mine || !skippedAuthor(m.who)) });
      if (route === 'GET /chats') return json(res, 200, (await serial(store.readChats)).map(hide));
      if (route === 'GET /unread') return json(res, 200, (await serial(store.readChats)).filter(wanted).map(hide));
      if (route === 'GET /drafts') return json(res, 200, Object.fromEntries(Object.entries(state.drafts).map(([n, d]) => [n, hideDraft(d)])));
      if (route === 'POST /notify') { // a Claude session tells the user something without opening anything
        const { title, message } = await body(req);
        need(title?.trim(), 'title');
        toast({ title, message: message ?? '', long: true });
        return json(res, 200, { shown: true });
      }
      if (route === 'GET /messages') {
        const part = url.searchParams.get('chat');
        need(part, 'chat');
        const n = Math.min(Number(url.searchParams.get('n') ?? 20), 500);
        const c = await find(part!);
        notToAi(c.title);
        const messages = forAi((await readHistory(c, n, { signal: gone.signal })).msgs);
        given(c.id); // what is written after this is news to the agent's reply (later.ts)
        return json(res, 200, { chat: c.title, messages });
      }
      if (route === 'GET /summary') { // the same summary the app's window shows
        const part = url.searchParams.get('chat');
        need(part, 'chat');
        const c = await find(part!);
        notToAi(c.title); // the plain summary skips this check for the window, but here it goes to an AI session
        const r = await windowAnswer(c.id, c.title, `n${Number(url.searchParams.get('n') ?? 100)}`, { plain: url.searchParams.has('plain'), session: true }, gone.signal); // plain: no tokens
        given(c.id);
        return json(res, 200, { chat: c.title, summary: r.text, count: r.count });
      }
      if (route === 'POST /send') { // goes out once the user confirms it in the app's card (confirmSend)
        const { chat, text } = await body(req);
        need(typeof chat === 'string' && typeof text === 'string' && text.trim(), 'chat and text');
        const c = await find(chat);
        if (!(await confirmSend(c.title, withLabel(text)))) return json(res, 403, { error: 'not sent: the user did not confirm it' });
        return json(res, 200, await inChat(c.id, () => teamsSend.send(c, withLabel(text))));
      }
      if (route === 'POST /draft') { // an answer card the user sends or rejects; nothing leaves without their click
        const { chat, text, note, project } = await body(req); // from tb.mts and from `Soroka.exe --mcp` (mcpStdio.ts, draft_reply)
        need(typeof chat === 'string' && typeof text === 'string' && text.trim(), 'chat and text');
        const who = typeof project === 'string' && project ? project : 'Claude';
        // a channel post handed over (channelPost.ts): a card for its thread, never at once (the leave is for one-on-ones)
        // what was written there after the agent got it, on its card (later.ts); no local data: Send still looks
        const news = async (d: { chatId: string; post?: string }, since: number) => {
          const got = await newer(d, since).catch(() => null);
          if (got?.length) log(`draft: ${got.length} new in its chat since the agent got it`);
          return { since, ...(got?.length ? { later: got } : {}) };
        };
        const post = fromPostKey(chat);
        if (post) {
          const title = await store.place(post.conv);
          if (!title) throw Object.assign(new Error('no channel post matches'), { status: 404 });
          notToAi(title);
          const after = await news({ chatId: post.conv, post: post.mid }, sinceFor(postKey(post.conv, post.mid)));
          const n = addDraft({ chatId: post.conv, post: post.mid, title, note: typeof note === 'string' && note.trim() ? note : t('drafts.thread', { title }), last: '', text,
            kind: 'request', from: 'ai', project: who, direct: false, ...after });
          toast({ title: typeof project === 'string' && project ? t('toast.agentSuggests', { project }) : t('toast.claudeSuggests'), message: `${title}: ${text}`, tone: 'accent', long: true, click: () => showDrafts(true) });
          return json(res, 200, { draft: n });
        }
        const c = await find(chat);
        notToAi(c.title); // an AI session does not get round «Не в ШІ»
        // but where the user let this agent write by itself today (src/autoSend.ts): at once, a card after it says so
        const direct = c.type === 'direct';
        const after = await news({ chatId: c.id }, sinceFor(c.id));
        const allowed = direct ? allowedFor(state.autoSend, c.id, who, Date.now()) : undefined;
        // the chat moved on since the agent read it: a card to look at, not a message at once
        if (allowed && after.later) log(`auto-send: ${who}'s chat moved on since it read it, a card instead`);
        const leave = after.later ? undefined : allowed;
        if (leave && takeSlot(leave, Date.now())) {
          saveState();
          await inChat(c.id, () => teamsSend.send(c, withLabel(text)));
          log(`auto-send: ${who} wrote into a chat it has leave for`);
          toast({ title: t('toast.agentSent', { project: who }), message: `${c.title}: ${text}`, long: true, click: () => openInTeams(c.id),
            actions: [{ label: t('act.openTeams'), run: () => openInTeams(c.id) }, { label: t('act.revoke'), run: () => {
              state.autoSend = revoke(state.autoSend, c.id, who); saveState(); log(`auto-send: ${who}'s leave taken back`);
            } }] });
          return json(res, 200, { sent: true });
        }
        if (leave) log(`auto-send: ${who} past 10 an hour, a card instead`);
        const n = addDraft({ chatId: c.id, title: c.title, note: typeof note === 'string' && note.trim() ? note : c.title, last: '', text, kind: 'request', preview: c.preview,
          from: 'ai', project: who, direct, ...after });
        // through --mcp any agent (Codex, Gemini, Copilot) with its project, as ask_colleague's toast; tb.mts is Claude's (2026-12-16)
        toast({ title: typeof project === 'string' && project ? t('toast.agentSuggests', { project }) : t('toast.claudeSuggests'), message: `${c.title}: ${text}`, tone: 'accent', long: true, click: () => showDrafts(true) });
        return json(res, 200, { draft: n });
      }
      if (route === 'POST /note') { // an agent's note into «(вы)», sent at once: only the user reads it (asks.ts)
        const { text, project } = await body(req);
        need(typeof text === 'string' && text.trim() && text.length <= 5000 && typeof project === 'string' && project, 'text (at most 5000) and project');
        await asks.note(text.trim(), project);
        return json(res, 200, { noted: true });
      }
      if (route === 'POST /ask') { // an agent's question to a colleague: a card the user sends (asks.ts)
        const { chat, question, project } = await body(req);
        need(typeof chat === 'string' && typeof question === 'string' && question.trim() && question.length <= 5000 && typeof project === 'string' && project, 'chat, question (at most 5000) and project');
        const c = await find(chat);
        notToAi(c.title); // an AI session does not get round «Не в ШІ»
        return json(res, 200, { question: asks.ask(c, question.trim(), project) });
      }
      if (route === 'POST /gif-search') {
        const { query, n } = await body(req);
        need(query?.trim(), 'query');
        return json(res, 200, await serial(() => teamsSend.gifSearch(query.trim(), Math.min(Number(n ?? 6), 20))));
      }
      if (route === 'POST /send-gif') {
        const { chat, query, src, text } = await body(req); // text: sent in the same message, before the GIF
        need(typeof chat === 'string' && typeof query === 'string' && query.trim(), 'chat and query');
        const c = await find(chat), said = typeof text === 'string' && text.trim() ? withLabel(text) : undefined;
        if (!(await confirmSend(c.title, `${said ? `${said}\n` : ''}GIF: ${query.trim()}`))) return json(res, 403, { error: 'not sent: the user did not confirm it' });
        return json(res, 200, await inChat(c.id, () => teamsSend.sendGif(c, query.trim(), typeof src === 'string' ? src : undefined, said)));
      }
      json(res, 404, { error: 'not found' });
    } catch (e) { json(res, (e as { status?: number }).status ?? 500, { error: errorText(e) }); }
  }).on('error', e => { // the port taken: Claude sessions reach that program instead, and tb.mts refuses its answers
    log('api:', e.message);
    toast({ title: t('toast.apiBusy', { port: PORT }), message: t('toast.apiBusyText'), tone: 'error', long: true });
  }).listen(PORT, '127.0.0.1', () => log(`api on 127.0.0.1:${PORT}`));
}
