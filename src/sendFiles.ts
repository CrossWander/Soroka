// An agent's files uploaded with no chat opened and nothing put into a compose box: Teams' own upload command, told to put them into the
// folder of the user's OneDrive where Teams keeps chat files (its code, 2026-12-27). They go out with the message (sendDirect.ts), and
// Teams itself opens them to the people of the chat then.
import { run, cdp, sleep, fail, type ChatRef } from './teams';
import { withTeams } from './teamsWindow';
import { withServices, operation, wordless, type Services } from './teamsClient';
import { fileName } from './shared/files';
import { log } from './base';
import type { SendFile } from './shared/drafts';

// same: throws once a file is not the one the user was shown (drafts.ts)
export type Attach = { files: SendFile[]; same: () => Promise<void> };
export const refused = (why: string) => Object.assign(fail(502, `Teams did not take the files (${why}), not sent`), { say: 'err.fileNotTaken' });

const SITE = operation('query', 'getPersonalFileDetails', 'getPersonalSiteInfoForUpload', { forceRefresh: 'Boolean' }, [['... on SharePointSiteInfo', ['siteUrl', 'listUrl', 'unifiedDomainSiteUrl']]]);
const UPLOAD = operation('mutation', 'uploadFile', 'uploadFile', { fileContainerId: 'ID!', fileUploadInput: 'FileUploadInput!' }, ['id', 'itemId', 'fileId', 'title', 'status', 'type', 'baseUrl', 'objectUrl',
  ['sharepointIds', ['driveId', 'listId', 'listItemUniqueId', 'siteId', 'siteUrl', 'webId']], 'previewUrl', 'previewHeight', 'previewWidth',
  ['error', ['code', 'context', 'subContext', ['reason', ['httpCode', 'internalErrorCode', 'errorCode']]]]]);
type Uploaded = Record<string, any>;
type Job = { input: HTMLInputElement; done: Uploaded[]; over?: true; error?: string; english?: boolean };

// These run in Teams' page. A send's own input, never in the page's sight, kept by the send's id: two sends at once do not mix.
const begin = (id: string, { client }: Services) => {
  if (!client) return false;
  const input = document.createElement('input'), w = window as any;
  input.type = 'file'; input.multiple = true;
  (w.__tbFiles ??= {})[id] = { input, done: [] };
  return true;
};
const go = ({ id, conv, SITE, UPLOAD }: { id: string; conv: string; SITE: unknown; UPLOAD: unknown }, { client, i18n }: Services) => {
  const jobs = (window as any).__tbFiles as Record<string, Job>, job = jobs[id];
  const none = () => {}, scenario = { name: 'documents_upload_file_chat', id, mark: none, appendEventData: none, stop: none, fail: none, cancel: none, incomplete: none }; // what Teams counts an upload by
  (async () => {
    const site = (await client.query({ query: SITE, variables: { forceRefresh: false } }))?.data?.getPersonalSiteInfoForUpload;
    if (!site?.siteUrl || !site.listUrl) throw new Error('no OneDrive');
    const key = 'files_chatFileShareFolder', named = i18n?.stringTranslate('files', key);
    job.english = !named || named === key; // Teams names the folder in its own language, and makes it when it is not there
    const { siteUrl, listUrl, unifiedDomainSiteUrl } = site, path = `/${listUrl.split('/').slice(3).join('/')}/${job.english ? 'Microsoft Teams Chat Files' : named}`;
    const siteInfo = { siteUrl, listUrl, folderRelativeUrl: path, ...(unifiedDomainSiteUrl ? { unifiedDomainSiteUrl } : {}) };
    for (const f of job.input.files!) {
      if (jobs[id] !== job) return; // given up meanwhile
      const file = /[#%]/.test(f.name) ? new File([f], f.name.replace(/[#%]/g, '_'), { type: f.type }) : f; // Teams puts the name into the address as it is
      const fileUploadInput = { id: crypto.randomUUID(), overwrite: false, overwriteFileNameConflict: true, silent: true, state: 'active', filePreviewPermissionId: conv, siteInfo };
      const r = await client.mutate({ mutation: UPLOAD, variables: { fileContainerId: id, fileUploadInput }, context: { file, scenario } });
      const u = r?.data?.uploadFile, e = u?.error;
      if (u?.status !== 'COMPLETE') throw new Error([u?.status, e?.code, e?.context, e?.subContext, ...Object.values(e?.reason ?? {})].filter(x => x && typeof x !== 'object').join(' ') || r?.errors?.map((x: any) => x.message).join(' | ') || 'no answer');
      job.done.push(u);
    }
  })().catch(e => { job.error = String(e?.message ?? e); }).then(() => { job.over = true; });
};
const look = (id: string) => { const j = (window as any).__tbFiles?.[id] as Job | undefined; return j ? { ...j, input: undefined } : null; };
const drop = (id: string) => { delete (window as any).__tbFiles?.[id]; };

// An uploaded file as a message takes it: Teams' own fields, the empty ones left out
const given = (o: Uploaded) => Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== '__typename' && (v || v === false)));
const inMessage = (u: Uploaded) => given({ id: u.fileId || u.itemId || u.id, itemId: u.itemId, title: u.title, type: u.type, baseUrl: u.baseUrl, objectUrl: u.objectUrl, sharepointIds: given(u.sharepointIds ?? {}),
  previewUrl: u.previewUrl, previewWidth: Math.round(u.previewWidth ?? 0), previewHeight: Math.round(u.previewHeight ?? 0), state: 'active', serviceName: 'p2p', isReferencedFile: false });
export type MessageFile = ReturnType<typeof inMessage>;

// The files in the user's OneDrive, for a message to c. Given to Teams in the queue of the work with its page, waited for out of it: the
// user's clicks and other sends go on. Not all of them there: an error and nothing sent; what did get there stays in the OneDrive.
export async function upload(c: ChatRef, { files, same }: Attach): Promise<MessageFile[]> {
  const id = crypto.randomUUID();
  try {
    await withTeams(async () => {
      await same(); // looked at before too, but the page may have been long in coming
      if (!(await run(withServices(begin), id))) throw refused('no command of Teams\' for it in the page');
      const { result } = await cdp('Runtime.evaluate', { expression: `window.__tbFiles[${JSON.stringify(id)}].input` });
      await cdp('DOM.setFileInputFiles', { files: files.map(f => f.path), objectId: result.objectId });
      await run(withServices(go), { id, conv: c.id, SITE, UPLOAD });
    });
    // a minute and a second more for each MB, two at most: the agent's call waits for it (mcpStdio.ts timeoutFor)
    for (const at = Date.now(), end = at + Math.min(60 + files.reduce((sum, f) => sum + f.size, 0) / 1024 ** 2, 120) * 1000; ; await sleep(500)) {
      const j: Omit<Job, 'input'> | null | undefined = await run(look, id).catch(e => (e.status === 503 ? null : undefined)); // no answer: asked again; 503: a call took the page
      if (j === null) throw refused('the page is another one now');
      const so = `${j?.done.length ?? 0} of ${files.length}`;
      if (j?.over && j.done.length === files.length) {
        log(`files: ${files.length} uploaded by Teams' own command, ${Date.now() - at} ms${j.english ? ', the folder by its English name' : ''}`);
        return j.done.map(inMessage);
      }
      if (j?.over) throw refused(`${so}: ${wordless(j.error ?? 'the input took fewer', files.map(f => fileName(f.path)))}`);
      if (Date.now() > end) throw refused(`${so} in time`);
    }
  } finally { void run(drop, id).catch(() => {}); }
}
