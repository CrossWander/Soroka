// An agent's files sent with no chat opened (src/sendFiles.ts, src/sendDirect.ts): the page's scripts run here against a stand-in of
// Teams' React context with its Apollo client; the file input is filled as the debugger fills it, the client uploads and sends.
import { beforeEach, expect, test, vi } from 'vitest';

type File = { name: string };
const h = vi.hoisted(() => ({ logs: [] as string[], did: [] as string[], data: [] as { id: string; at: number; mine: boolean; text: string; files?: { name: string }[] }[], messages: [] as any[], uploads: [] as any[],
  site: null as unknown, upload: null as unknown as (file: { name: string }, input: any) => unknown, send: null as unknown as (message: any) => unknown, fiber: null as unknown, folder: '', inside: 0, given: 0, lost: 0, queue: 0, deaf: 0, dark: false, gone: false, asked: [] as string[], page: {} as Record<string, any> }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/teamsWindow', () => ({ withTeams: async (fn: () => unknown) => { vi.advanceTimersByTime(h.queue); h.inside++; try { return await fn(); } finally { h.inside--; } }, inChat: (_id: string, fn: () => unknown) => { h.did.push('opened'); return fn(); } }));
vi.mock('../src/teamsSend', async () => ({ ...(await vi.importActual<object>('../src/teamsSend')), send: async () => { h.did.push('typed'); } }));
vi.mock('../src/store', () => ({ latest: async () => (h.dark ? null : [...h.data]) }));
vi.mock('../src/teams', async () => ({ ...(await vi.importActual<object>('../src/teams')),
  sleep: async (ms: number) => { vi.advanceTimersByTime(ms); await new Promise(r => setImmediate(r)); },
  run: async (fn: unknown, arg: unknown) => {
    if (h.gone) throw Object.assign(new Error('Teams page not loaded yet'), { status: 503 });
    if (h.uploads.length && h.deaf-- > 0) throw new Error('the Teams page did not answer');
    vi.stubGlobal('window', h.page);
    vi.stubGlobal('document', { querySelector: (s: string) => (s === '[data-tid="app-bar-wrapper"]' && h.fiber ? { __reactFiber$x: h.fiber } : null), createElement: (tag: string) => ({ tag, files: [] }) });
    const out = JSON.stringify(await (0, eval)(`(${fn})(${JSON.stringify(arg)})`));
    return out === undefined ? undefined : JSON.parse(out);
  },
  cdp: async (method: string, p: any) => {
    vi.stubGlobal('window', h.page);
    if (method === 'Runtime.evaluate') { const input = (0, eval)(p.expression); return { result: input ? { objectId: input } : {} }; }
    expect([method, p.objectId.type, p.objectId.multiple]).toEqual(['DOM.setFileInputFiles', 'file', true]);
    h.given++; p.objectId.files = p.files.slice(h.lost).map((f: string) => ({ name: f.slice(f.lastIndexOf('\\') + 1) }));
  } }));
const { sendTo } = await import('../src/sendDirect');

// A document built by hand as its text, to be read against Teams' own
const said = (n: any): string => (n.kind === 'Document' ? said(n.definitions[0]) : n.kind === 'OperationDefinition' ? `${n.operation} ${n.name.value}(${n.variableDefinitions.map(said).join()}) ${said(n.selectionSet)}`
  : n.kind === 'VariableDefinition' ? `${said(n.variable)}:${said(n.type)}` : n.kind === 'NonNullType' ? `${said(n.type)}!` : n.kind === 'NamedType' ? n.name.value : n.kind === 'Variable' ? `$${n.name.value}`
  : n.kind === 'SelectionSet' ? `{${n.selections.map(said).join()}}` : n.kind === 'InlineFragment' ? `... on ${said(n.typeCondition)} ${said(n.selectionSet)}` : n.kind === 'Argument' ? `${n.name.value}:${said(n.value)}`
  : /\W/.test(n.name.value) ? 'not a field' : `${n.name.value}${n.arguments.length ? `(${n.arguments.map(said).join()})` : ''}${n.selectionSet ? ` ${said(n.selectionSet)}` : ''}`);
const CHAT = { id: '19:c1', title: 'Команда каси' }, LOG = { path: 'C:\\Звіти\\каса.log', size: 12, at: 0 }, B = { path: 'C:\\b.txt', size: 1, at: 0 }, TWO = [LOG, B];
const SITE = { __typename: 'SharePointSiteInfo', siteUrl: 'https://my.example.test/personal/olena', listUrl: 'https://my.example.test/personal/olena/Documents' };
const taken = (f: File, n = h.uploads.length) => ({ data: { uploadFile: { __typename: 'FileUpload', id: `up${n}`, fileId: `guid${n}`, itemId: `item${n}`, status: 'COMPLETE', title: f.name, type: 'txt', baseUrl: SITE.siteUrl, objectUrl: `${SITE.listUrl}/x/${f.name}`,
  sharepointIds: { __typename: 'SharepointInfo', siteUrl: SITE.siteUrl, listItemUniqueId: `guid${n}` }, previewUrl: '', previewWidth: 0, previewHeight: 0, error: null as unknown } } });
const sends = (text: string, files = [LOG], same = async () => {}): Promise<any> => sendTo(CHAT, text, { files, same }).then(() => 'sent', e => e);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(Date.now() + 3_600_000), toFake: ['Date', 'setTimeout'] });
  h.logs.length = h.did.length = h.data.length = h.messages.length = h.uploads.length = h.given = h.lost = h.queue = h.deaf = h.asked.length = 0; h.page = {}; h.folder = 'Файли чату';
  h.site = SITE; h.dark = h.gone = false;
  h.upload = async f => taken(f);
  h.send = async m => { h.data.push({ id: `m${h.data.length}`, at: Date.now(), mine: true, text: m.content.split(/&nbsp;|<[^>]*>/).join(''), files: (m.files ?? []).map((f: any) => ({ name: f.title })) }); return { data: { sendMessage: { id: 'm' } } }; };
  const client = { query: async (o: any) => (h.asked.push(said(o.query)), { data: { [o.query.definitions[0].selectionSet.selections[0].name.value]: h.site } }),
    mutate: async ({ mutation, variables, context }: any) => {
      h.asked.push(said(mutation));
      const what = mutation.definitions[0].selectionSet.selections[0].name.value;
      if (what === 'uploadFile') { h.uploads.push({ ...variables, file: context.file.name, scenario: context.scenario }); return h.upload(context.file, variables.fileUploadInput); }
      expect(what).toBe('sendMessage');
      h.messages.push({ convId: variables.convId, ...variables.message });
      return h.send(variables.message);
    } };
  h.fiber = { memoizedProps: { value: { client } }, return: { memoizedProps: { value: { stringTranslate: (_ns: string, key: string) => (key === 'files_chatFileShareFolder' ? h.folder : key) } }, return: null } };
});

test('uploaded by Teams\' own command into the folder it keeps chat files in, then one message with the text and the files; no chat opened, nothing typed', async () => {
  expect(await sends('Ось лог', TWO)).toBe('sent');
  expect(h.did).toEqual([]);
  expect(h.uploads.map(u => [u.file, u.fileUploadInput])).toEqual(['каса.log', 'b.txt'].map(name => [name, { id: expect.stringMatching(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/), overwrite: false, overwriteFileNameConflict: true, silent: true, state: 'active', filePreviewPermissionId: '19:c1',
    siteInfo: { siteUrl: SITE.siteUrl, listUrl: SITE.listUrl, folderRelativeUrl: '/personal/olena/Documents/Файли чату' } }]));
  expect(new Set(h.uploads.map(u => u.fileUploadInput.id)).size, 'an id of its own each, a GUID: a file too big for one request goes in parts by it').toBe(2);
  expect(h.uploads[0].scenario, 'Teams takes the quick way of a chat\'s file by this name').toMatchObject({ name: 'documents_upload_file_chat', appendEventData: expect.any(Function), mark: expect.any(Function) });
  expect(h.messages).toEqual([{ convId: '19:c1', clientMessageId: expect.stringMatching(/^\d{15,19}$/), messageType: 'RichText/Html', content: '<p>Ось лог</p>', files: [
    { id: 'guid1', itemId: 'item1', title: 'каса.log', type: 'txt', baseUrl: SITE.siteUrl, objectUrl: `${SITE.listUrl}/x/каса.log`, state: 'active', serviceName: 'p2p', isReferencedFile: false, sharepointIds: { siteUrl: SITE.siteUrl, listItemUniqueId: 'guid1' } },
    expect.objectContaining({ id: 'guid2', title: 'b.txt' })] }]);
  expect(h.asked[0]).toBe('query getPersonalFileDetails($forceRefresh:Boolean) {getPersonalSiteInfoForUpload(forceRefresh:$forceRefresh) {... on SharePointSiteInfo {siteUrl,listUrl,unifiedDomainSiteUrl}}}');
  expect(h.asked[1]).toMatch(/^mutation uploadFile\(\$fileContainerId:ID!,\$fileUploadInput:FileUploadInput!\) \{uploadFile\(fileContainerId:\$fileContainerId,fileUploadInput:\$fileUploadInput\) \{id,.*sharepointIds \{driveId,.*error \{code,.*reason \{httpCode,/);
  expect(h.asked[3]).toBe('mutation AppsChatSendMessageMutation($convId:ID!,$message:SendMessageInput!,$action:SendMessageAction!) {sendMessage(convId:$convId,message:$message,action:$action) {id}}');
  await vi.waitFor(() => expect(h.logs.join('\n')).toMatch(/files: 2 uploaded[\s\S]*as written/));
  expect(h.logs.join('\n'), 'counts only').not.toMatch(/каса|b\.txt|olena|Файли|19:c1/);
  expect(h.page.__tbFiles, 'nothing kept in the page').toEqual({});
});

test('files with no text: the empty line Teams itself puts there; a picture keeps its preview', async () => {
  h.upload = async f => { const r = taken(f); Object.assign(r.data.uploadFile, { previewUrl: 'https://img.example.test/v1/objects/0-weu-d1/views/imgo', previewWidth: 640.4, previewHeight: 480 }); return r; };
  expect(await sends('')).toBe('sent');
  expect(h.messages[0].content).toBe('<p>&nbsp;</p>');
  expect(h.messages[0].files[0]).toMatchObject({ previewUrl: 'https://img.example.test/v1/objects/0-weu-d1/views/imgo', previewWidth: 640, previewHeight: 480 });
  expect(h.messages[0].computed, 'the picture told of as Teams tells of one').toEqual({ amsReferences: ['0-weu-d1'] });
});

test('one of them not taken: nothing sent; the user told so, the log why, without a name, an address or a path', async () => {
  const REPORT = { path: 'C:\\Звіти\\каса-звіт.log', size: 2, at: 0 };
  const no = [async (f: File) => { const r = taken(f); Object.assign(r.data.uploadFile, { status: 'FAILED', error: { code: 'FileAccessDenied', context: 'FileUploadService', reason: { httpCode: '403' } } }); return r; },
    async (f: File) => { throw new Error(`PUT https://my.example.test/personal/olena/${encodeURIComponent(f.name)} of /personal/olena/Documents/Файли чату/${f.name} failed: FileAccessDenied 403`); },
    async (f: File) => { throw new Error(`FileAccessDenied 403: ${f.name}, каса-звіт 1.log`); }, // renamed by Teams: such a name was there
    async () => ({ data: { uploadFile: null } })];
  for (const [i, why] of no.entries()) {
    h.uploads.length = 0;
    h.upload = async f => (f.name === 'каса-звіт.log' ? why(f) : taken(f));
    const e = await sends('Ось лог', [LOG, REPORT]);
    expect([e.say, e.unsure, h.messages, h.did]).toEqual(['err.fileNotTaken', undefined, [], []]);
    expect(e.message).toMatch(i < 3 ? /FileAccessDenied.*403.*not sent/ : /not sent/);
    expect(e.message).not.toMatch(/каса|звіт|olena|Файли/);
  }
});

test('a name with # or %, which cut the address Teams uploads to: a sign in their place', async () => {
  expect(await sends('Ось лог', [{ path: 'C:\\Звіт #3, 100%.txt', size: 1, at: 0 }])).toBe('sent');
  expect(h.uploads.map(u => u.file)).toEqual(['Звіт _3, 100_.txt']);
});

test('no such command in the page, or no OneDrive: nothing sent, nothing typed either', async () => {
  h.site = null;
  expect(await sends('Ось лог')).toMatchObject({ say: 'err.fileNotTaken', message: expect.stringContaining('no OneDrive') });
  const fiber = h.fiber;
  h.fiber = null;
  expect(await sends('Ось лог')).toMatchObject({ say: 'err.fileNotTaken', message: expect.stringContaining('no command of Teams') });
  expect([h.uploads, h.messages, h.did]).toEqual([[], [], []]);
  Object.assign(h, { site: SITE, fiber, upload: async (f: File) => { h.fiber = null; return taken(f); } }); // gone by the time to send
  expect(await sends('Ось лог')).toMatchObject({ say: 'err.fileNotTaken' });
  expect([h.uploads.length, h.messages, h.did]).toEqual([1, [], []]);
});

test('the folder\'s name not translated by the page: Teams\' own English one', async () => {
  h.folder = 'files_chatFileShareFolder';
  expect(await sends('Ось лог')).toBe('sent');
  expect(h.uploads[0].fileUploadInput.siteInfo.folderRelativeUrl).toBe('/personal/olena/Documents/Microsoft Teams Chat Files');
  expect(h.logs.join('\n')).toContain('the folder by its English name');
});

test('files changed by the time Teams would get them: not given', async () => {
  expect(await sends('Ось лог', [LOG], async () => { throw new Error('changed'); })).toMatchObject({ message: 'changed' });
  expect([h.given, h.uploads, h.messages]).toEqual([0, [], []]);
  h.lost = 1; // one gone from the disk in that moment
  expect(await sends('Ось лог', TWO)).toMatchObject({ say: 'err.fileNotTaken', message: expect.stringContaining('1 of 2') });
  expect(h.messages).toEqual([]);
});

test('while they upload other work with Teams goes on; not there in time, or the page loaded anew: nothing sent, a late one neither', async () => {
  let end!: () => void, held = -1;
  h.upload = f => { setImmediate(() => setImmediate(() => { held = h.inside; })); return new Promise(ok => { end = () => ok(taken(f)); }); };
  const started = Date.now(), late = await sends('Ось лог', TWO);
  expect([late.say, held]).toEqual(['err.fileNotTaken', 0]);
  expect(late.message).toMatch(/0 of 2/);
  expect(Date.now() - started).toBeGreaterThan(60_000);
  end();
  await new Promise(r => setImmediate(r));
  expect([h.uploads.length, h.messages], 'given up: the second one not begun').toEqual([1, []]);
  h.upload = () => { h.gone = true; return new Promise(() => {}); }; // a call took the page: a fresh one, nothing loaded in it yet
  const at = Date.now(), call = await sends('Ось лог');
  expect([call.say, Date.now() - at < 5000]).toEqual(['err.fileNotTaken', true]);
  h.gone = false;
  h.upload = () => { h.page = {}; return new Promise(() => {}); };
  const gone = await sends('Ось лог');
  expect([gone.say, h.messages]).toEqual(['err.fileNotTaken', []]);
  expect(gone.message).toMatch(/another one now/);
});

test('a long wait for the page, other work before it: not taken off the upload\'s time; a look the page did not answer is taken again', async () => {
  h.queue = 100_000; h.deaf = 2;
  h.upload = async f => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); return taken(f); };
  expect(await sends('Ось лог')).toBe('sent');
});

test('two sends at once: each with its own file', async () => {
  const free: (() => void)[] = [];
  h.upload = f => new Promise(ok => { const n = h.uploads.length; free.push(() => ok(taken(f, n))); if (free.length === 2) free.reverse().forEach(go => go()); });
  await Promise.all([sends('перший', [LOG]), sends('другий', [B])]);
  expect(h.messages.map(m => [m.content, m.files.map((f: any) => f.title)]).sort()).toEqual([['<p>другий</p>', ['b.txt']], ['<p>перший</p>', ['каса.log']]]);
});

test('the message not confirmed: in the chat with its file, sent; the words there without the file, or nothing: not sure, never typed', async () => {
  const send = h.send;
  h.send = async m => { await send(m); throw new Error('Network request failed'); };
  expect(await sends('Ось лог')).toBe('sent');
  expect(await sends(''), 'a file alone').toBe('sent');
  h.send = async m => { await send({ ...m, files: [] }); throw new Error('Network request failed'); };
  expect(await sends('Ось лог')).toMatchObject({ unsure: true });
  h.send = async () => { throw new Error('no access given to каса.log'); };
  expect(await sends('Ось лог')).toMatchObject({ message: 'err.sentUnsure', unsure: true });
  h.send = () => { queueMicrotask(() => vi.advanceTimersByTime(30_000)); return new Promise(() => {}); };
  expect(await sends('Ось лог')).toMatchObject({ unsure: true });
  expect(h.logs.join('\n')).toMatch(/no access given[\s\S]*no answer in 25 s/); // longer than for a text: Teams opens the files to the chat's people first
  expect(h.logs.join('\n')).not.toContain('каса');
  h.send = send;
  await sendTo(CHAT, 'текст');
  expect(h.did, 'the next text not typed because of a file').toEqual([]);
});

test('Teams says sent, and the message is in the chat without its file: not sure; nothing to look in: Teams\' word is taken', async () => {
  const send = h.send;
  h.send = async m => send({ ...m, files: [] });
  expect(await sends('Ось лог')).toMatchObject({ message: 'err.sentUnsure', unsure: true });
  expect(h.logs.join('\n')).toContain('not as written');
  h.send = send; h.dark = true;
  expect(await sends('Ось лог')).toBe('sent');
});

test('texts gone the old way for 10 minutes after a failure: files, with no other way, still go by the command', async () => {
  const send = h.send;
  h.send = async () => { throw new Error('refused'); };
  await expect(sendTo(CHAT, 'текст')).rejects.toMatchObject({ unsure: true });
  h.send = send;
  expect(await sends('Ось лог')).toBe('sent');
  expect(h.did).toEqual([]);
});
