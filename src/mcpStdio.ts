// `Soroka.exe --mcp` (entry.ts): the MCP server an AI agent starts, over stdio. It loads nothing of the app — no window, no
// single-instance lock, no Teams — and forwards each tool call to the running Soroka through its local API, signed with
// token.txt as tb.mts signs: the token stays in Soroka's own processes. JSON-RPC lines on fd 0 and fd 1: Electron's main
// process on Windows ends process.stdin at once, and fd 0 read directly works (the 2026-12-12 probe). Logs go to stderr.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { answersText, answersTool, askTool, channelTool, chatsTool, draftTool, gifsTool, launch, mcpReply, newsText, noteTool, notifyTool, postTool, projectFolder, projectName, readTool, refused, searchTool, sendGifTool, summaryTool, waitAnswer, watchCommand } from './mcp';
import type { DraftAnswer, SendAsk } from './mcp';
import type { NewsAnswer } from './channelRead';
import type { Question } from './askAnswers';

// Each line answered on its own, as soon as its answer is ready: a question waiting up to 50 s for a colleague holds no other
// call (JSON-RPC pairs answers to calls by id). A line that is not JSON gets the parse error. The client's answer to the
// server's own request (asker) goes to onResponse and is never answered back.
export function answerLines(reply: (msg: unknown) => Promise<unknown | undefined>, write: (o: unknown) => void, onResponse?: (msg: unknown) => void) {
  return (line: string) => {
    let msg: unknown;
    try { msg = JSON.parse(line); } catch { return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    const m = msg as Record<string, unknown> | null;
    if (m && typeof m === 'object' && !('method' in m) && 'id' in m && ('result' in m || 'error' in m)) return onResponse?.(msg);
    void reply(msg).then(answer => { if (answer !== undefined) write(answer); }, () => { /* mcpReply turns a tool's failure into its answer */ });
  };
}

// The server's own requests to the client, each answered by its id: the result, undefined for an error. signal: no longer needed, the
// client takes it down, and an answer after that goes nowhere.
export function asker(write: (o: unknown) => void) {
  const waiting = new Map<string, (result: unknown) => void>();
  let n = 0;
  return {
    request: (method: string, params?: object, signal?: AbortSignal) => new Promise<unknown>(r => {
      if (signal?.aborted) return r(undefined);
      const id = `soroka-${++n}`;
      waiting.set(id, r);
      signal?.addEventListener('abort', () => {
        if (waiting.delete(id)) write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id } });
        r(undefined);
      });
      write({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
    }),
    onResponse: (msg: unknown) => {
      const { id, result } = msg as { id: string; result?: unknown };
      waiting.get(id)?.(result);
      waiting.delete(id);
    },
  };
}

// A reply told to go, where Soroka asks first (api.ts sendQuestion): the client shows the question to the user, who answers it; the
// agent has no part in it. Clients of 2025-06-18 name no modes: forms.
export const canAsk = (capabilities: unknown) => {
  const e = (capabilities as { elicitation?: { form?: unknown; url?: unknown } } | undefined)?.elicitation;
  return !!e && typeof e === 'object' && (!!e.form || !e.url);
};
export async function askUser(request: (method: string, params: object, signal?: AbortSignal) => Promise<unknown>, { id, message }: SendAsk, signal?: AbortSignal) {
  const r = await request('elicitation/create', { message, requestedSchema: { type: 'object', properties: {} } }, signal) as { action?: unknown } | undefined;
  return { ask: id, answer: r?.action === 'accept' || r?.action === 'decline' ? r.action : 'cancel' };
}

// One JSON-RPC message per line: chunks joined and split, a "\r\n" ending trimmed, blank lines skipped.
export function lineReader(onLine: (line: string) => void) {
  let buf = '';
  return (chunk: string) => {
    buf += chunk;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (line.trim()) onLine(line);
    }
  };
}

// A call to the running Soroka's API, signed as tb.mts signs it (method, path, time, a one-time nonce, the body's hash); its answer must be
// signed to that nonce, or another program holds the port. The API's own error text comes back as the error.
// First a look with nothing in it (GET /ping): only Soroka can sign its answer, so the words of the call never go to a stand-in, another
// user's program that took the port while Soroka was not running.
// timeoutMs: a program on the port that takes the call and never answers would hold this one and every call after it.
// No body: a GET (the reading routes), its query in the signed path.
// chat_summary makes the AI read up to 500 messages: minutes (cut at 60 s, review of Q56). A client with a shorter limit of its
// own (Codex: 60 s) cuts the call, and Soroka stops the summary with it (api.ts).
// a summary has minutes; a GIF waits for the user's click on its confirm card up to 3 minutes; a reply told to go for its sending
export const timeoutFor = (urlPath: string) => (urlPath.startsWith('/summary') ? 170_000 : /^\/(send-gif|draft)\b/.test(urlPath) ? 190_000 : 60_000);
type To = { token: string; port: number; fetchFn?: typeof fetch; timeoutMs?: number };
export async function forward(urlPath: string, body: unknown, { timeoutMs = timeoutFor(urlPath), ...to }: To) {
  await signed('/ping', undefined, { ...to, timeoutMs: Math.min(timeoutMs, 10_000) }).catch(e => { throw Object.assign(e, { late: false }); }); // nothing went yet
  return signed(urlPath, body, { ...to, timeoutMs });
}
async function signed(urlPath: string, body: unknown, { token, port, fetchFn = fetch, timeoutMs = 0 }: To) {
  const sign = (...parts: string[]) => crypto.createHmac('sha256', token).update(parts.join('\n')).digest('hex');
  const nonce = crypto.randomBytes(16).toString('hex'), ts = String(Date.now()), signal = AbortSignal.timeout(timeoutMs);
  const method = body === undefined ? 'GET' : 'POST', text = body === undefined ? undefined : JSON.stringify(body), hash = crypto.createHash('sha256').update(text ?? '').digest('hex');
  const res = await fetchFn(`http://127.0.0.1:${port}${urlPath}`, { method, body: text, signal,
    headers: { 'content-type': 'application/json', 'x-nonce': nonce, 'x-ts': ts, 'x-sig': sign(method, urlPath, ts, nonce, hash) } }).catch(() => null);
  if (!res) throw signal.aborted ? Object.assign(new Error(`Soroka did not answer in ${Math.round(timeoutMs / 1000)} s`), { late: true }) : new Error('Soroka is not running');
  const got = await res.text();
  if (res.headers.get('x-sig') !== sign(nonce, String(res.status), crypto.createHash('sha256').update(got).digest('hex'))) throw new Error('the answer was not signed by Soroka');
  const answer = JSON.parse(got);
  if (!res.ok) throw Object.assign(new Error(String(answer.error ?? res.status)), { status: res.status });
  return answer;
}

// A reply told to go and no answer in time: Soroka may still be sending it (an upload takes minutes), so it is not «not sent»
export const maybeSent = (told: boolean) => (e: Error & { late?: boolean }): DraftAnswer => { if (told && e.late) return { why: 'unsure' }; throw e; };

// The API's port: SOROKA_PORT, never PORT — an agent hands its own environment to the servers it starts, and PORT there is
// usually its project's dev server.
export const mcpPort = (env: NodeJS.ProcessEnv) => Number(env.SOROKA_PORT) || 8765;

// `Soroka.exe --mcp --watch-post "post:…"`: looks for news under a channel post and ends with it, for an agent to run in the background —
// Claude Code wakes when such a command ends, at work or waiting. Asked of the running Soroka every 15 s, 4 hours at most.
// alive: the session that started it is; a watch left behind by a closed terminal tells nobody, so it ends without a word
const LOOK = 15_000;
export async function watch(get: (q: { since?: number; told?: number }) => Promise<NewsAnswer>, sleep: (ms: number) => Promise<void>, alive = () => true) {
  let since: number | undefined; // how far it has looked
  const look = async () => { const r = await get({ since }); since = r.since ?? since; return r; };
  let lost = 0; // looks failed one after another; counted, not timed: the computer may sleep in between
  for (let n = 0; n <= 4 * 3_600_000 / LOOK; n++) {
    if (n) await sleep(LOOK);
    if (!alive()) return '';
    try {
      const { channel, total, messages } = await look();
      lost = 0;
      if (!messages.length) continue;
      await sleep(20_000); // people write in several short ones
      const more = await look().catch(() => ({ total: 0, messages: [] }));
      if (!alive()) return '';
      await get({ told: since }).catch(() => {}); // not marked: told once more by the next run
      return newsText(channel, total + more.total, [...messages, ...more.messages]);
    } catch (e) {
      const { message, status } = e as Error & { status?: number };
      if (status && status < 500) return `The watch is over. ${refused(message)}`;
      if (++lost > 10 * 60_000 / LOOK) return `Could not look for 10 minutes (${message}). The watch is over: run the same command again once Soroka works.`;
    }
  }
  return 'Nothing new under the post in 4 hours. The watch is over: run the same command again if the post still matters.';
}
export function watchPost(key: string) {
  const { app, port, token } = connect();
  const up = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
  const started = process.ppid, had = up(started); // gone at once: started with «&», nothing to tell by
  void watch(async ({ since, told }) => forward(`/post-news?${new URLSearchParams({ post: key, ...(since ? { since: `${since}` } : {}), ...(told ? { told: `${told}` } : {}), via: 'mcp' })}`,
    undefined, { token: token(), port, timeoutMs: 10_000 }), ms => new Promise(r => setTimeout(r, ms)), () => !had || up(started))
    .then(text => { if (text) fs.writeSync(1, `${text}\n`); }).finally(() => app.exit(0));
}

// What the server and the watch have in common: this process beside the running Soroka, and what signs its calls
function connect() {
  const { app } = require('electron') as typeof import('electron'); // here, not at the top: vitest loads this file without Electron
  app.disableHardwareAcceleration();
  // stderr like stdout: fd 2 directly; a failed log is dropped, and nothing thrown reaches Electron's error dialog
  const log = (s: string) => { try { fs.writeSync(2, `soroka mcp: ${s}\n`); } catch { /* no stderr */ } };
  process.on('uncaughtException', e => log(`uncaught: ${e.message}`));
  process.on('unhandledRejection', e => log(`unhandled: ${e instanceof Error ? e.message : String(e)}`));
  const port = mcpPort(process.env);
  const tokenFile = path.join(app.getPath('userData'), 'token.txt');
  // Chromium of this process keeps away from the running Soroka's profile (its Teams sign-in): a folder of its own
  app.setPath('userData', path.join(app.getPath('temp'), 'soroka-mcp'));
  const token = () => { // read per call: Soroka may make it after this process started
    if (!fs.existsSync(tokenFile)) throw new Error('Soroka has never run on this computer');
    return fs.readFileSync(tokenFile, 'utf8').trim();
  };
  return { app, log, port, token };
}

export function serve() {
  const { app, log, port, token } = connect();
  // ?via=mcp: Soroka refuses it while «Доступ агентів» is off (agentAccess.ts agentRefused); tb.mts's /draft goes on.
  const write = (o: unknown) => fs.writeSync(1, `${JSON.stringify(o)}\n`);
  // project: the name its notes and questions are signed with (projectName): the client's roots, asked once it is initialized
  // and again when they change; a call waits for them up to 2 s
  const { request, onResponse } = asker(write);
  let client = '', canRoots = false, asks = false, roots: string[] = [], rootsReady: Promise<void> = new Promise(() => {});
  const askRoots = () => {
    rootsReady = request('roots/list').then(r => {
      const list = (r as { roots?: { uri?: unknown }[] } | undefined)?.roots;
      if (Array.isArray(list)) roots = list.map(x => String(x.uri ?? ''));
    });
  };
  // agent: the whole folder, by which the user's leave to write goes (autoSend.ts)
  const who = async () => {
    if (canRoots) await Promise.race([rootsReady, new Promise(r => setTimeout(r, 2000))]);
    const agent = projectFolder(process.cwd(), roots);
    return { project: projectName(agent, client), agent };
  };
  const call = async (route: string, body: object, timeoutMs?: number) => forward(`${route}?via=mcp`, { ...body, ...await who() }, { token: token(), port, timeoutMs });
  const get = (route: string, query: Record<string, string> = {}) => forward(`${route}?${new URLSearchParams({ ...query, via: 'mcp' })}`, undefined, { token: token(), port });
  const look = async (n: string, ms: number) => ((await call('/answers', { q: n }, ms)).questions as Question[])[0];
  const wait = (n: string, budgetMs: number) => waitAnswer(n, budgetMs, look);
  const tools = [
    draftTool(async (chat, text, note, send, signal, files, quote) => {
      let r: DraftAnswer = await call('/draft', { chat, text, note, send, asks, files, quote }).catch(maybeSent(send));
      if (r.ask) {
        const answer = await askUser(request, r.ask, signal);
        log(`asked here: ${answer.answer}`);
        r = await call('/draft-answer', answer).catch(maybeSent(answer.answer === 'accept'));
      }
      log(r.sent ? 'draft sent' : `draft ${r.draft ? `#${r.draft}` : 'held'}${r.why ? `, not sent: ${r.why}` : ''}${r.later ? `, ${r.later.length} new` : ''}`);
      return r;
    }),
    noteTool(async text => { await call('/note', { text }); log('note'); }),
    askTool(async (chat, question) => {
      const { question: n } = await call('/ask', { chat, question });
      log(`question #${n}`);
      return String(n);
    }, wait),
    answersTool(wait, async () => {
      const qs = (await call('/answers', {})).questions as Question[];
      return qs.length ? answersText(qs) : 'No questions from this project in the last 7 days.';
    }),
    chatsTool(unread => get(unread ? '/unread' : '/chats')),
    readTool((chat, n) => get('/messages', { chat, n: String(n) })),
    summaryTool((chat, n) => get('/summary', { chat, n: String(n) })),
    channelTool(({ channel = '', query = '', days = '', n }) => get('/posts', { channel, query, days: String(days), n: String(n) })),
    searchTool(({ query, days = '', chat = '', n, around }) => get('/search', { query, days: String(days), chat, n: String(n), around: String(around) })),
    postTool((post, n) => get('/post', { post, n: String(n) }), watchCommand(launch(app))),
    notifyTool(async (title, message) => { await call('/notify', { title, message }); log('notify'); }),
    gifsTool((query, n) => call('/gif-search', { query, n })),
    sendGifTool(async (chat, query, src, text) => { await call('/send-gif', { chat, query, src, text }); log('gif sent'); }),
  ];
  const calls = new Map<unknown, AbortController>(); // the client may give up on a call while the user is asked
  const reply = (msg: unknown) => {
    const m = msg as { id?: unknown; method?: unknown; params?: { requestId?: unknown; clientInfo?: { name?: unknown }; capabilities?: { roots?: unknown; elicitation?: unknown } } };
    if (typeof m?.method === 'string') log(m.method);
    if (m?.method === 'initialize') { client = String(m.params?.clientInfo?.name ?? ''); canRoots = !!m.params?.capabilities?.roots; asks = canAsk(m.params?.capabilities); }
    if (canRoots && (m?.method === 'notifications/initialized' || m?.method === 'notifications/roots/list_changed')) askRoots();
    if (m?.method === 'notifications/cancelled') calls.get(m.params?.requestId)?.abort();
    const call = new AbortController();
    if (m?.method === 'tools/call') calls.set(m.id, call);
    return mcpReply(msg, tools, app.getVersion(), call.signal).finally(() => { if (calls.get(m?.id) === call) calls.delete(m.id); });
  };
  const onLine = answerLines(reply, write, onResponse);
  const input = fs.createReadStream('', { fd: 0, encoding: 'utf8', autoClose: false });
  input.on('data', lineReader(line => {
    try { onLine(line); } catch (e) { log(`error: ${e instanceof Error ? e.message : String(e)}`); }
  }) as (chunk: string | Buffer) => void);
  input.on('end', () => app.exit(0)); // the agent closed the session
  input.on('error', e => { log(`stdin: ${e.message}`); app.exit(1); });
}
