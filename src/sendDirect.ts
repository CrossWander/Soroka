// A message sent without opening its chat, by the command Teams' own quick replies in its notifications go by: the page's Apollo
// client told `sendMessage` with the chat's id and the text as HTML (Teams' code, 2026-12-26). Teams sends it, no request and no
// token of Soroka's. ponytail: an inner API of Teams, as teams.openAt's: without it the caller types the message as before.
import { run, plain, sleep, fail, type ChatRef } from './teams';
import { withServices, operation, wordless, type Services } from './teamsClient';
import { upload, refused, type Attach, type MessageFile } from './sendFiles';
import { TEAMS_EMOJI, send, replyInThread } from './teamsSend';
import { withTeams, inChat } from './teamsWindow';
import * as store from './store';
import { log, errorText } from './base';
import { t } from './i18n';
import type { Quote } from './shared/drafts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// an address without the stop or the bracket after it (one with its pair inside stays), or an emoji
const PART = /(https?:\/\/(?:\([^\s<>"()]*\)|[^\s<>"()])*(?:\([^\s<>"()]*\)|[^\s<>".,;:!?()\]'»]))|\p{Extended_Pictographic}\uFE0F?/gu;
const linked = (s: string) => {
  let out = '', at = 0;
  for (const m of s.matchAll(PART)) {
    out += esc(s.slice(at, m.index)); at = m.index + m[0].length;
    const emoji = TEAMS_EMOJI[m[0]]?.[1], x = esc(m[0]);
    // Teams' serializer makes its picture of any element marked so (EmoticonSerializer)
    out += m[1] ? `<a href="${x}" title="${x}">${x}</a>` : emoji ? `<img itemtype="http://schema.skype.com/Emoji" itemid="${emoji}" alt="${x}" title="${x}">` : x;
  }
  return out + esc(s.slice(at));
};
// The Markdown agents write, as Teams' own: `code`, **bold** (not the stars of a path or a sum), a «## heading» as a bold line, a
// block of code, a table (its class is put by Teams' serializer). Lists read well as typed. Jira's markup (||head||, *bold*, # item)
// is another one: a text written for an issue goes as it is.
const MARK = /`([^`]+)`|(?<![\p{L}\p{N}/*])\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*(?![\p{L}\p{N}/*])/gu;
const marked = (s: string): string => {
  let out = '', at = 0;
  for (const m of s.matchAll(MARK)) { out += linked(s.slice(at, m.index)) + (m[1] ? `<code>${esc(m[1])}</code>` : `<strong>${marked(m[2]!)}</strong>`); at = m.index + m[0].length; }
  return out + linked(s.slice(at));
};
const lineHtml = (line: string) => marked(line.replace(/\t/g, '    ').replace(/^ +| {2,}/g, x => '\u00a0'.repeat(x.length))); // HTML draws several spaces as one, and none at a line's start
const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'));
const columns = (line = '') => { const all = line.includes('|') ? cells(line) : []; return all.every(c => /^:?-+:?$/.test(c)) ? all.length : 0; }; // of the line under a table's head
const FENCE = /^\s*```\s*$/;
export function asHtml(text: string) {
  const lines = text.split('\n'), out: string[] = [];
  let par: string[] = [];
  const close = () => { if (par.length) out.push(`<p>${par.map(lineHtml).join('<br>')}${par.at(-1)!.trim() ? '' : '&nbsp;'}</p>`); par = []; }; // a blank line before a table: an empty last line is not drawn
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!, end = /^\s*```[\w+#-]*\s*$/.test(line) ? lines.findIndex((l, n) => n > i && FENCE.test(l)) : -1;
    if (end > 0) { close(); out.push(`<pre><code>${lines.slice(i + 1, end).map(esc).join('<br>')}</code></pre>`); i = end; continue; }
    if (/^#{2,6} +\S/.test(line) && !lines[i - 1]?.trim()) { par.push(`**${line.replace(/^#+ +/, '').replaceAll('**', '').trim()}**`); continue; } // right under a line it is an item of Jira's list
    // the agent's 🤖, or a note's words, stand before the first bar of a table that begins the text
    const wide = columns(lines[i + 1]), bar = wide && /\|\s*$/.test(line) && cells(line).length === wide + 1 ? line.indexOf('|') : 0, top = line.slice(bar);
    if (!wide || !top.includes('|') || cells(top).length !== wide) { par.push(line); continue; }
    if (bar) par.push(line.slice(0, bar));
    close();
    const rows = [cells(top).map(c => `<strong>${marked(c.replaceAll('**', ''))}</strong>`)];
    for (i++; lines[i + 1]?.includes('|'); i++) { const r = cells(lines[i + 1]!); rows.push([...r, ...Array(Math.max(0, wide - r.length)).fill('')].map(marked)); }
    out.push(`<table><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
  }
  if (par.length) out.push(`<p>${par.map(lineHtml).join('<br>')}</p>`);
  return out.join('');
}

// A quoted message as Teams' own compose box writes one (createBlockquoteTag, 2026-12-29); its card in the chat leads to the message
const quoteHtml = (q: Quote) => `<blockquote itemscope="" itemtype="http://schema.skype.com/Reply" itemid="${esc(q.id)}"><strong itemprop="mri" itemid="${esc(q.from)}">${esc(q.who)}</strong>`
  + `<span itemprop="time" itemid="${esc(q.id)}"></span><p itemprop="preview">${esc(q.text)}</p></blockquote>`;

// Copied out of a card: the table and the bold as they are sent, for an editor that takes HTML (a sent message being edited in Teams), and
// the text as it is for the rest. An emoji stays itself: the mark above is for Teams' serializer.
export const forClipboard = (text: string) => {
  const html = asHtml(text).replace(/<img [^>]*?alt="([^"]*)"[^>]*>/g, '$1');
  return { 'text/plain': text.replace(/\r?\n/g, '\r\n'), ...(/<(?:table|strong|code)>/.test(html) && { 'text/html': html }) };
};

const ARGS = { convId: 'ID!', message: 'SendMessageInput!', action: 'SendMessageAction!' }, mutationOf = (args: Record<string, string>) => operation('mutation', 'AppsChatSendMessageMutation', 'sendMessage', args, ['id']);
const MUTATION = mutationOf(ARGS), IN_CHANNEL = mutationOf({ ...ARGS, sendFromChannel_ToBeRefactored: 'Boolean' }); // in a channel one argument more, as Teams' own box there gives it (looked at 2026-12-26 and 30)
type Answer = { none?: true; error?: string };
// Runs in Teams' page
const command = ({ mutation, variables, ms }: { mutation: unknown; variables: unknown; ms: number }, { client }: Services): Answer | Promise<Answer> => {
  if (!client) return { none: true };
  const sent = (async () => client.mutate({ mutation, variables }))().then(
    (r: any) => ((Object.values(r?.data ?? {})[0] as any)?.id ? {} : { error: r?.errors?.map((e: any) => e.message).join(' | ') || 'no message came back' }),
    (e: any) => ({ error: String(e?.message ?? e) }));
  return Promise.race([sent, new Promise<Answer>(ok => setTimeout(() => ok({ error: `no answer in ${ms / 1000} s` }), ms))]);
};

let offUntil = 0, threadsOff = false; // after a failure: the next try goes the old way; into threads, till Soroka starts again
// true: sent. false: not called (no such command here, or off after a failure), the caller types it. Called and not confirmed,
// the chat's local data without the message: an error, and never typed by itself — it could go twice.
// files: uploaded already (sendFiles.ts), Teams opens them to the chat's people as it sends. They have no old way: a failure turns none on.
// post: a channel post's id, c the channel: the reply goes into its thread. Astray it would be a new post for the whole channel, so it is
// sent only where the thread can be read, and looked for there; not found, the user is told to look and no other goes this way.
// still: asked right before the call, for what goes with no click (takes.ts): the queue may be long, and much may come up meanwhile. No: false
export const sendDirect = async (c: ChatRef, text: string, files: MessageFile[] = [], quote?: Quote, post?: string, still?: () => Promise<boolean>): Promise<boolean> => (post ? !threadsOff : files.length > 0 || Date.now() >= offUntil) && withTeams(async () => {
  const read = () => (post ? store.thread(c.id, post) : store.latest(c.id, 10));
  const at = Date.now(), before = (await read())?.map(m => m.id);
  if (post && !before?.includes(post)) { log('send: the thread is not to be read here, typed as before'); return false; }
  // the user's own message, new since then, in Teams' data of the chat: with these words and files, or without (there its text
  // has no bars, stars and dashes of the Markdown asHtml made a table or bold)
  const words = (s: string) => plain(s).replace(/[\s|*`#:\\-]+/g, '');
  const inData = async () => {
    if (!before) return 'not to be read';
    for (let i = 0; ; i++) {
      const own = (await read())?.filter(m => m.mine && !before.includes(m.id)) ?? [];
      if (own.some(m => words(m.text) === words(text) && (m.files?.length ?? 0) >= files.length)) return 'as written';
      if (i === 8) return own.length ? 'not as written' : 'not there';
      await sleep(1000);
    }
  };
  const content = (quote ? quoteHtml(quote) : '') + (text ? asHtml(text) : '<p>&nbsp;</p>'); // files alone: as Teams sends them
  const pictures = files.flatMap(f => /\/v1(?:\/[^/]+)?\/objects\/([^/]+)/i.exec(f.previewUrl ?? '')?.[1] ?? []); // their previews, as Teams tells of them
  const variables = { convId: c.id, action: 'Create', message: { clientMessageId: `${Date.now()}${String(Math.random()).slice(2, 8)}`, messageType: 'RichText/Html', content, ...(files.length ? { files } : {}), ...(pictures.length ? { computed: { amsReferences: pictures } } : {}), ...(post ? { replyChainId: post } : {}) }, ...(post ? { sendFromChannel_ToBeRefactored: true } : {}) };
  if (still && !(await still())) return false;
  const r: Answer = await run(withServices(command), { mutation: post ? IN_CHANNEL : MUTATION, variables, ms: files.length ? 25_000 : 15_000 }).catch((e: Error & { status?: number }) => {
    if (e.status === 503) throw e; // the page not loaded: nothing was called
    return { error: errorText(e) };
  });
  if (r.none) { log(`send: no command of Teams' for it in the page${files.length ? '' : ', typed as before'}`); return false; }
  const took = `${Date.now() - at} ms`;
  if (!r.error) log(`send: by Teams' own command, ${files.length ? `${files.length} files with it, ` : ''}${quote ? 'with a quote, ' : ''}no ${post ? 'post' : 'chat'} opened, ${took}`);
  const looked = inData().then(how => { log(`send: ${r.error ? `Teams' own command: ${wordless(r.error, files.map(f => f.title))}, ${took}; ` : ''}in the ${post ? "thread's" : "chat's"} data: ${how}`); return how; });
  if (!r.error && !files.length && !post) { void looked.catch(() => {}); return true; }
  const how = await looked; // with files Teams' word is not enough: the words could go without them; nor with a thread, see above
  if (how === 'as written' || (!r.error && (how === 'not to be read' || (post && how === 'not as written')))) return true;
  if (post) threadsOff = true; else if (!files.length) offUntil = Date.now() + 10 * 60_000;
  throw Object.assign(fail(502, t(post ? 'err.threadUnsure' : 'err.sentUnsure')), { unsure: true });
});
// A message of the user's own taken back as Teams' «Delete» does it (Teams' code, tried 2027-01-01): in the chat stands «deleted» for it. Only for a mark
// Soroka wrote by itself (takes.ts). false: Teams did not say it is done
const DELETE = operation('mutation', 'ComponentsMessageSharedDeleteMessageMutation', 'deleteMessage', { convId: 'ID!', messageId: 'ID!' }, ['id']);
export const takeBack = (convId: string, messageId: string): Promise<boolean> => withTeams(async () => {
  const at = Date.now(), r: Answer = await run(withServices(command), { mutation: DELETE, variables: { convId, messageId }, ms: 15_000 }).catch(e => ({ error: errorText(e) }));
  log(`send: a message of Soroka's own ${r.none || r.error ? `not taken back: ${r.none ? 'no command in the page' : wordless(r.error!)}` : "taken back by Teams' own command"}, ${Date.now() - at} ms`);
  return !r.none && !r.error;
});
// A message into a chat, with one of its messages quoted or not, or with post into that channel post's thread: by Teams' own command, else
// typed there as before (teamsSend.ts). With files by the command only: nothing of theirs is ever put into a compose box.
export const sendTo = async (c: ChatRef, text: string, attach?: Attach, quote?: Quote, post?: string) => {
  if (post) { if (!(await sendDirect(c, text, [], undefined, post))) await inChat(undefined, () => replyInThread({ conv: c.id, mid: post, title: c.title }, text)); return; }
  if (attach) { if (!(await sendDirect(c, text, await upload(c, attach), quote))) throw refused('no command to send by after the upload'); }
  else if (!(await sendDirect(c, text, [], quote))) await inChat(c.id, () => send(c, text, { quote: quote?.id }));
};
