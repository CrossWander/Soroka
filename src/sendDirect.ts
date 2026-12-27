// A message sent without opening its chat, by the command Teams' own quick replies in its notifications go by: the page's Apollo
// client told `sendMessage` with the chat's id and the text as HTML (Teams' code, 2026-12-26). Teams sends it, no request and no
// token of Soroka's. ponytail: an inner API of Teams, as teams.openAt's: without it the caller types the message as before.
import { run, plain, sleep, fail, type ChatRef } from './teams';
import { withServices, operation, wordless, type Services } from './teamsClient';
import { upload, refused, type Attach, type MessageFile } from './sendFiles';
import { TEAMS_EMOJI, send } from './teamsSend';
import { withTeams, inChat } from './teamsWindow';
import * as store from './store';
import { log, errorText } from './base';
import { t } from './i18n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// an address without the stop or the bracket after it (one with its pair inside stays), or an emoji
const PART = /(https?:\/\/(?:\([^\s<>"()]*\)|[^\s<>"()])*(?:\([^\s<>"()]*\)|[^\s<>".,;:!?()\]'»]))|\p{Extended_Pictographic}\uFE0F?/gu;
const lineHtml = (line: string) => {
  let out = '', at = 0;
  const s = line.replace(/\t/g, '    ').replace(/^ +| {2,}/g, x => '\u00a0'.repeat(x.length)); // HTML draws several spaces as one, and none at a line's start
  for (const m of s.matchAll(PART)) {
    out += esc(s.slice(at, m.index)); at = m.index + m[0].length;
    const emoji = TEAMS_EMOJI[m[0]]?.[1], x = esc(m[0]);
    // Teams' serializer makes its picture of any element marked so (EmoticonSerializer)
    out += m[1] ? `<a href="${x}" title="${x}">${x}</a>` : emoji ? `<img itemtype="http://schema.skype.com/Emoji" itemid="${emoji}" alt="${x}" title="${x}">` : x;
  }
  return out + esc(s.slice(at));
};
export const asHtml = (text: string) => `<p>${text.split('\n').map(lineHtml).join('<br>')}</p>`;

const MUTATION = operation('mutation', 'AppsChatSendMessageMutation', 'sendMessage', { convId: 'ID!', message: 'SendMessageInput!', action: 'SendMessageAction!' }, ['id']);
type Answer = { none?: true; error?: string };
// Runs in Teams' page
const command = ({ mutation, variables, ms }: { mutation: unknown; variables: unknown; ms: number }, { client }: Services): Answer | Promise<Answer> => {
  if (!client) return { none: true };
  const sent = (async () => client.mutate({ mutation, variables }))().then(
    (r: any) => (r?.data?.sendMessage?.id ? {} : { error: r?.errors?.map((e: any) => e.message).join(' | ') || 'no message came back' }),
    (e: any) => ({ error: String(e?.message ?? e) }));
  return Promise.race([sent, new Promise<Answer>(ok => setTimeout(() => ok({ error: `no answer in ${ms / 1000} s` }), ms))]);
};

let offUntil = 0; // after a failure: the next try goes the old way
// true: sent. false: not called (no such command here, or off after a failure), the caller types it. Called and not confirmed,
// the chat's local data without the message: an error, and never typed by itself — it could go twice.
// files: uploaded already (sendFiles.ts), Teams opens them to the chat's people as it sends. They have no old way: a failure turns none on.
export const sendDirect = async (c: ChatRef, text: string, files: MessageFile[] = []): Promise<boolean> => (files.length > 0 || Date.now() >= offUntil) && withTeams(async () => {
  const at = Date.now(), before = (await store.latest(c.id, 10))?.map(m => m.id);
  // the user's own message, new since then, in Teams' data of the chat: with these words and files, or without
  const inData = async () => {
    if (!before) return 'not to be read';
    for (let i = 0; ; i++) {
      const own = (await store.latest(c.id, 10))?.filter(m => m.mine && !before.includes(m.id)) ?? [];
      if (own.some(m => plain(m.text) === plain(text) && (m.files?.length ?? 0) >= files.length)) return 'as written';
      if (i === 8) return own.length ? 'not as written' : 'not there';
      await sleep(1000);
    }
  };
  const content = text ? asHtml(text) : '<p>&nbsp;</p>'; // files alone: as Teams sends them
  const pictures = files.flatMap(f => /\/v1(?:\/[^/]+)?\/objects\/([^/]+)/i.exec(f.previewUrl ?? '')?.[1] ?? []); // their previews, as Teams tells of them
  const variables = { convId: c.id, action: 'Create', message: { clientMessageId: `${Date.now()}${String(Math.random()).slice(2, 8)}`, messageType: 'RichText/Html', content, ...(files.length ? { files } : {}), ...(pictures.length ? { computed: { amsReferences: pictures } } : {}) } };
  const r: Answer = await run(withServices(command), { mutation: MUTATION, variables, ms: files.length ? 25_000 : 15_000 }).catch((e: Error & { status?: number }) => {
    if (e.status === 503) throw e; // the page not loaded: nothing was called
    return { error: errorText(e) };
  });
  if (r.none) { log(`send: no command of Teams' for it in the page${files.length ? '' : ', typed as before'}`); return false; }
  const took = `${Date.now() - at} ms`;
  if (!r.error) log(`send: by Teams' own command, ${files.length ? `${files.length} files with it, ` : ''}no chat opened, ${took}`);
  const looked = inData().then(how => { log(`send: ${r.error ? `Teams' own command: ${wordless(r.error, files.map(f => f.title))}, ${took}; ` : ''}in the chat's data: ${how}`); return how; });
  if (!r.error && !files.length) { void looked.catch(() => {}); return true; }
  const how = await looked; // with files Teams' word is not enough: the words could go without them
  if (how === 'as written' || (!r.error && how === 'not to be read')) return true;
  if (!files.length) offUntil = Date.now() + 10 * 60_000;
  throw Object.assign(fail(502, t('err.sentUnsure')), { unsure: true });
});
// A message into a chat: by Teams' own command, else typed in it as before (a quote and the text in the box in sight: teamsSend.send).
// With files by the command only: nothing of theirs is ever put into a compose box.
export const sendTo = async (c: ChatRef, text: string, attach?: Attach) => {
  if (attach) { if (!(await sendDirect(c, text, await upload(c, attach)))) throw refused('no command to send by after the upload'); }
  else if (!(await sendDirect(c, text))) await inChat(c.id, () => send(c, text));
};
