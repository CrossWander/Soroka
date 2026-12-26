// A message sent without opening its chat, by the command Teams' own quick replies in its notifications go by: the page's Apollo
// client told `sendMessage` with the chat's id and the text as HTML (Teams' code, 2026-12-26). Teams sends it, no request and no
// token of Soroka's. ponytail: an inner API of Teams, as teams.openAt's: without it the caller types the message as before.
import { run, plain, sleep, fail, type ChatRef } from './teams';
import { TEAMS_EMOJI, send, replyInThread } from './teamsSend';
import { withTeams, inChat } from './teamsWindow';
import * as store from './store';
import { log, errorText } from './base';
import { t } from './i18n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// an address without the stop or the bracket after it, or an emoji
const PART = /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'»])|\p{Extended_Pictographic}\uFE0F?/gu;
const lineHtml = (line: string) => {
  let out = '', at = 0;
  const s = line.replace(/^ +| {2,}/g, x => '\u00a0'.repeat(x.length)); // HTML draws several spaces as one, and none at a line's start
  for (const m of s.matchAll(PART)) {
    out += esc(s.slice(at, m.index)); at = m.index + m[0].length;
    const emoji = TEAMS_EMOJI[m[0]]?.[1], x = esc(m[0]);
    // Teams' serializer makes its picture of any element marked so (EmoticonSerializer)
    out += m[1] ? `<a href="${x}" title="${x}">${x}</a>` : emoji ? `<img itemtype="http://schema.skype.com/Emoji" itemid="${emoji}" alt="${x}" title="${x}">` : x;
  }
  return out + esc(s.slice(at));
};
export const asHtml = (text: string) => `<p>${text.split('\n').map(lineHtml).join('<br>')}</p>`;

// mutation AppsChatSendMessageMutation($convId: ID!, $action: SendMessageAction!, $message: SendMessageInput!) {
//   sendMessage(convId: $convId, action: $action, message: $message) { id } }
// parsed by hand: the page's own parser is out of reach. In a channel one argument more, as Teams' own box there gives it.
const name = (value: string) => ({ kind: 'Name', value }), variable = (v: string) => ({ kind: 'Variable', name: name(v) });
const IN_CHAT = { convId: 'ID', action: 'SendMessageAction', message: 'SendMessageInput' }, IN_CHANNEL = { ...IN_CHAT, sendFromChannel_ToBeRefactored: 'Boolean' };
const mutationOf = (args: Record<string, string>) => ({ kind: 'Document', definitions: [{ kind: 'OperationDefinition', operation: 'mutation', name: name('AppsChatSendMessageMutation'), directives: [],
  variableDefinitions: Object.entries(args).map(([v, type]) => ({ kind: 'VariableDefinition', variable: variable(v), directives: [], type: { kind: 'NonNullType', type: { kind: 'NamedType', name: name(type) } } })),
  selectionSet: { kind: 'SelectionSet', selections: [{ kind: 'Field', name: name('sendMessage'), directives: [],
    arguments: Object.keys(args).map(v => ({ kind: 'Argument', name: name(v), value: variable(v) })),
    selectionSet: { kind: 'SelectionSet', selections: [{ kind: 'Field', name: name('id'), arguments: [], directives: [] }] } }] } }] });

type Answer = { none?: true; error?: string };
// Runs in Teams' page. The client nearest to the page's root: the app's own, a part of the page may have another.
const command = ({ mutation, variables, ms }: { mutation: unknown; variables: unknown; ms: number }): Answer | Promise<Answer> => {
  const el = document.querySelector('[data-tid="app-bar-wrapper"]') as any, key = el && Object.keys(el).find(k => k.startsWith('__reactFiber$'));
  let client: any;
  for (let f = key ? el[key] : null; f; f = f.return) {
    const c = f.memoizedProps?.value?.client;
    if (typeof c?.mutate === 'function' && typeof c.query === 'function') client = c;
  }
  if (!client) return { none: true };
  const sent = (async () => client.mutate({ mutation, variables }))().then(
    (r: any) => (r?.data?.sendMessage?.id ? {} : { error: r?.errors?.map((e: any) => e.message).join(' | ') || 'no message came back' }),
    (e: any) => ({ error: String(e?.message ?? e) }));
  return Promise.race([sent, new Promise<Answer>(ok => setTimeout(() => ok({ error: `no answer in ${ms / 1000} s` }), ms))]);
};
// Teams' error without the message's words: GraphQL quotes a value it refuses, its own reason stands after the last "; "
const wordless = (e: string) => e.replace(/(got invalid value )[\s\S]*(?=; )/, '$1…').slice(0, 200);

let offUntil = 0; // after a failure: the next try goes the old way
// true: sent. false: not called (no such command here, or off after a failure), the caller types it. Called and not confirmed,
// the chat's local data without the message: an error, and never typed by itself — it could go twice.
// post: a channel post's id, c the channel: the reply goes into its thread. Without that id it would be a new post there.
export const sendDirect = async (c: ChatRef, text: string, post?: string): Promise<boolean> => Date.now() >= offUntil && withTeams(async () => {
  const read = () => (post ? store.thread(c.id, post) : store.latest(c.id, 10));
  const at = Date.now(), before = (await read())?.map(m => m.id);
  // the user's own message, new since then, in Teams' data of the chat: with these words, or with others only
  const inData = async () => {
    if (!before) return 'not to be read';
    for (let i = 0; ; i++) {
      const own = (await read())?.filter(m => m.mine && !before.includes(m.id)) ?? [];
      if (own.some(m => plain(m.text) === plain(text))) return 'as written';
      if (i === 8) return own.length ? 'other words' : 'not there';
      await sleep(1000);
    }
  };
  const variables = { convId: c.id, action: 'Create', message: { clientMessageId: `${Date.now()}${String(Math.random()).slice(2, 8)}`, messageType: 'RichText/Html', content: asHtml(text), ...(post ? { replyChainId: post } : {}) },
    ...(post ? { sendFromChannel_ToBeRefactored: true } : {}) };
  const r: Answer = await run(command, { mutation: mutationOf(post ? IN_CHANNEL : IN_CHAT), variables, ms: 15_000 }).catch((e: Error & { status?: number }) => {
    if (e.status === 503) throw e; // the page not loaded: nothing was called
    return { error: errorText(e) };
  });
  if (r.none) { log("send: no command of Teams' for it in the page, typed as before"); return false; }
  const took = `${Date.now() - at} ms`, where = post ? "thread's" : "chat's";
  if (!r.error) {
    log(`send: by Teams' own command, no ${post ? 'post' : 'chat'} opened, ${took}`);
    void inData().then(how => log(`send: in the ${where} data: ${how}`)).catch(() => {});
    return true;
  }
  const how = await inData();
  log(`send: Teams' own command: ${wordless(r.error)}, ${took}; in the ${where} data: ${how}`);
  if (how === 'as written') return true;
  offUntil = Date.now() + 10 * 60_000;
  throw fail(502, t('err.sentUnsure'));
});
// A message into a chat, or with post into that channel post's thread: by Teams' own command, else typed there as before (a quote
// and the text in the box in sight: teamsSend.send)
export const sendTo = async (c: ChatRef, text: string, post?: string) => {
  if (await sendDirect(c, text, post)) return;
  await (post ? inChat(undefined, () => replyInThread({ conv: c.id, mid: post, title: c.title }, text)) : inChat(c.id, () => send(c, text)));
};
