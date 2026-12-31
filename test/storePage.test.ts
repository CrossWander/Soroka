import { expect, test, vi } from 'vitest';
import { storePage, type StoreChat, type StoreMessage, type StoreTalk, type StoreThread } from '../src/storePage';
import { fold } from '../src/words';

// Teams' IndexedDB as storePage reads it: databases by name, stores of records, getAll (through an index too), read only
const fakeIdb = (dbs: Record<string, Record<string, unknown[]>>) => ({
  databases: async () => Object.keys(dbs).map(name => ({ name })),
  open: (name: string) => {
    const r: Record<string, any> = {};
    setTimeout(() => {
      if (!dbs[name]) return r.onupgradeneeded?.();
      const store = (s: string) => {
        const all = { getAll: () => { const q: Record<string, any> = {}; setTimeout(() => { q.result = dbs[name][s]; q.onsuccess(); }); return q; } };
        return { ...all, index: () => all };
      };
      r.result = { name, objectStoreNames: { contains: (s: string) => s in dbs[name] }, close() {}, transaction: (s: string) => ({ objectStore: () => store(s) }) };
      r.onsuccess();
    });
    return r;
  },
});

test("storePage conversations: a meeting chat's series is picked; a chat or broken JSON has none", async () => {
  const whole = { subject: 'Щоденна нарада', meetingJoinUrl: 'https://teams.example/join', organizerId: 'o', startTime: '2026-07-06T06:30:00Z',
    endTime: '2026-07-06T06:45:00Z', isCancelled: false, eventType: 'RecurringMaster',
    eventRecurrenceRange: { startDate: '2026-07-06', endDate: '4500-12-31T12:00:00+00:00' },
    eventRecurrencePattern: { patternType: 'Weekly', weekly: { interval: 1, daysOfTheWeek: ['Monday'] } } };
  const lastMessage = { id: '1', fromUserId: 'me', preview: '', content: '' };
  Object.assign(globalThis, { indexedDB: fakeIdb({ 'Teams:conversation-manager:s': { conversations: [
    { id: '48:notes', type: 'StreamOfNotes', lastMessage },
    { id: 'm1', type: 'Meeting', threadProperties: { topic: 'Щоденна нарада', meeting: JSON.stringify(whole) }, lastMessage },
    { id: 'c1', type: 'Chat', threadProperties: { topic: 'Група', meeting: JSON.stringify(whole) }, lastMessage },
    { id: 'm2', type: 'Meeting', threadProperties: { topic: 'Зламана', meeting: '{' }, lastMessage },
  ] } }) });
  const { chats } = await storePage({ op: 'conversations' }) as { chats: StoreChat[] };
  const by = (id: string) => chats.find(c => c.id === id)!;
  expect(by('m1').meeting).toEqual({ startTime: '2026-07-06T06:30:00Z', endTime: '2026-07-06T06:45:00Z', isCancelled: false, eventType: 'RecurringMaster',
    endDate: '4500-12-31T12:00:00+00:00', patternType: 'Weekly', interval: 1, days: ['Monday'] }); // no join link, no organizer
  expect('meeting' in by('c1')).toBe(false);
  expect('meeting' in by('m2')).toBe(false);
});

// A meeting's call in its chat, as Teams writes it (2026-12-10, the daily): an Event/Call message when the first one joins
// ("<partlist …>"), and one beginning "<ended/>" when it is over. Only the times and whether it ended leave the page.
test('storePage calls: the call events of a chat since a time, oldest first, nothing else', async () => {
  const m = (id: string, at: number, messageType: string, content: string) => ({ id, originalArrivalTime: at, messageType, content, imDisplayName: 'Хтось' });
  Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': [
    { messageMap: { a: m('a', 500, 'Event/Call', '<partlist alt ="">yesterday</partlist>'), b: m('b', 3000, 'Event/Call', '<ended/><partlist count="14"></partlist>') } },
    { messageMap: { c: m('c', 1000, 'Event/Call', '<partlist alt =""></partlist><meetingDetails>…</meetingDetails>'), d: m('d', 2000, 'RichText/Html', '<p>привіт</p>') } },
  ] } }) });
  expect(await storePage({ op: 'calls', suffix: 's', id: 'm1', since: 800 })).toEqual([{ at: 1000, ended: false }, { at: 3000, ended: true }]);
});

// Teams' call history, as its Calls view lists it (seen 2026-12-05 and 2026-12-11): one record per call
test("storePage callHistory: Teams' call history as StoreCall, deleted ones out", async () => {
  const rec = { callId: 'c1', startTime: '2026-12-05T12:19:02.3671898Z', callState: 'Missed', callDirection: 'Incoming', callType: 'TwoParty',
    originatorParticipant: { id: '8:orgid:aaaa-1', displayName: 'Олена Приклад' }, targetParticipant: { id: '8:orgid:0000-me' } };
  Object.assign(globalThis, { indexedDB: fakeIdb({ 'Teams:call-history-manager:s': { 'call-history': [rec, { ...rec, callId: 'c2', isDeleted: true }] } }) });
  expect(await storePage({ op: 'callHistory', suffix: 's' })).toEqual([{ id: 'c1', at: '2026-12-05T12:19:02.3671898Z', state: 'Missed', direction: 'Incoming',
    kind: 'TwoParty', from: '8:orgid:aaaa-1', to: '8:orgid:0000-me', name: 'Олена Приклад', thread: '' }]);
});
test('storePage callHistory: a store Teams renamed fails, naming no database suffix', async () => {
  Object.assign(globalThis, { indexedDB: fakeIdb({ 'Teams:call-history-manager:cl:tenant:user:ru-ru': { calls: [] } }) });
  await expect(storePage({ op: 'callHistory', suffix: 'cl:tenant:user:ru-ru' })).rejects.toThrow(/^no store call-history$/);
});

// The nest's read (rich): a message's own links with their words, its attachments, a file sent alone (2026-12-11: Teams 26304
// keeps properties.files as a JSON string, the sharing link in fileInfo.shareUrl; a file alone has content '')
const chain = { messageMap: {
  a: { id: '1796461200000', originalArrivalTime: 1796461200000, messageType: 'RichText/Html', imDisplayName: 'Олена Приклад', creator: '8:orgid:a',
    content: '<p>Звіт <a href="https://example.com/r?x=1&amp;y=2"><b>тут</b></a>, <a href=\'https://example.com/q\'>план <i>на</i> тиждень</a>, пошта <a href="mailto:a@example.com">a</a> '
      + '<a href="javascript:alert(1)">x</a> <a href="/rel">r</a> <a href="">e</a> <a href="https://example.com/pic"><img src="https://example.com/p.png"></a></p>' },
  b: { id: '1796461260000', originalArrivalTime: 1796461260000, messageType: 'RichText/Html', imDisplayName: 'Марко', creator: '8:orgid:me', isSentByCurrentUser: true,
    content: '', properties: { files: JSON.stringify([
      { fileName: 'Plan.docx', objectUrl: 'https://example.sharepoint.com/Plan.docx', fileInfo: { shareUrl: 'https://example.sharepoint.com/:w:/g/Plan' } },
      { title: 'Notes.txt', objectUrl: 'https://example.sharepoint.com/Notes.txt' }, { fileName: 'x', objectUrl: 'file://c/x' }]) } },
  c: { id: '1796461320000', originalArrivalTime: 1796461320000, messageType: 'RichText/Html', imDisplayName: 'Іван Петренко', creator: '8:orgid:c',
    content: '<blockquote itemtype="http://schema.skype.com/Reply"><a href="https://old.example.com">old</a></blockquote><p>ok</p>' },
} };
const read = async (rich?: boolean) => {
  Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': [chain] } }) });
  return (await storePage({ op: 'messages', suffix: 's', id: 'c', since: 0, max: 10, rich }) as { msgs: StoreMessage[] }).msgs;
};
test('storePage: rich, a link keeps its address and words — tags inside left out, &amp; decoded, either quotes, a picture link without words; mail, script, relative and empty addresses dropped', async () => {
  expect((await read(true))[0].links).toEqual([{ url: 'https://example.com/r?x=1&y=2', text: 'тут' }, { url: 'https://example.com/q', text: 'план на тиждень' },
    { url: 'https://example.com/pic', text: '' }]);
});
test('storePage: rich, a file its name and address — the sharing link before the file itself, https only; a file alone kept', async () => {
  const b = (await read(true))[1];
  expect([b.text, b.mine, b.links, b.files]).toEqual(['', true, [], [{ name: 'Plan.docx', url: 'https://example.sharepoint.com/:w:/g/Plan' },
    { name: 'Notes.txt', url: 'https://example.sharepoint.com/Notes.txt' }]]);
});
test("storePage: without rich the messages are as before — no links or files, a file alone dropped; a quoted reply's link is not the message's own", async () => {
  const plain = await read();
  expect(plain.map(m => m.text)).toEqual(['Звіт тут, план на тиждень, пошта a x r e', 'ok']);
  expect(plain.some(m => 'links' in m || 'files' in m)).toBe(false);
  expect((await read(true)).at(-1)!.links).toEqual([]);
});

// A channel post's thread (2026-12-13): one record of replychains-2, keyed [channel, post id]; the post's subject comes with it
test("storePage thread: only the asked post's chain, oldest first, the post with its subject; system and deleted ones out", async () => {
  const m = (id: string, content: string, more: object = {}) => ({ id, originalArrivalTime: Number(id), messageType: 'RichText/Html', imDisplayName: 'Олена Приклад', creator: '8:orgid:a', content, ...more });
  const post = { conversationId: '19:ch@thread.tacv2', replyChainId: '1000', messageMap: {
    r2: m('1002', '<p>друга</p>'), p: m('1000', '<p>Сервіс не відповідає</p>', { properties: { subject: 'Тема поста' } }), r1: m('1001', '<p>перша</p>', { properties: { subject: '' } }),
    s: m('1003', '<p>x</p>', { messageType: 'ThreadActivity/AddMember' }), d: m('1004', '<p>y</p>', { deletionInfo: { at: 1 } }) } };
  const other = { conversationId: '19:ch@thread.tacv2', replyChainId: '2000', messageMap: { o: m('2000', '<p>інший пост</p>') } };
  Object.assign(globalThis, { IDBKeyRange: { only: () => null, bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': [other, post] } }) });
  const { msgs } = await storePage({ op: 'thread', suffix: 's', id: '19:ch@thread.tacv2', root: '1000' }) as { msgs: StoreMessage[] };
  expect(msgs.map(x => [x.id, x.text, x.subject])).toEqual([['1000', 'Сервіс не відповідає', 'Тема поста'], ['1001', 'перша', undefined], ['1002', 'друга', undefined]]);
});

// Reactions on a message (2026-12-16, Teams' own code: properties.emotions, { key, users: [{ mri, time }] }, an array or its
// JSON): each with its kind, who by their id, and when; none, no field
test('storePage: a message\'s reactions, as an array or as JSON; none without', async () => {
  const at = 1796461200000, msg = (id: string, emotions?: unknown) => ({ id, originalArrivalTime: Number(id), messageType: 'RichText/Html', imDisplayName: 'Марко',
    creator: '8:orgid:me', isSentByCurrentUser: true, content: '<p>питання</p>', ...(emotions ? { properties: { emotions } } : {}) });
  Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': [{ messageMap: {
    a: msg(String(at), [{ key: 'like', users: [{ mri: '8:orgid:a', time: at + 5 }, { mri: '8:orgid:b', time: at + 9 }] }]),
    b: msg(String(at + 60_000), JSON.stringify([{ key: 'heart', users: [{ mri: '8:orgid:a', time: at + 60_005 }] }])),
    c: msg(String(at + 120_000)) } }] } }) });
  const msgs = (await storePage({ op: 'messages', suffix: 's', id: 'c', since: 0, max: 10 }) as { msgs: StoreMessage[] }).msgs;
  expect(msgs.map(m => m.reactions)).toEqual([[{ key: 'like', from: '8:orgid:a', at: at + 5 }, { key: 'like', from: '8:orgid:b', at: at + 9 }],
    [{ key: 'heart', from: '8:orgid:a', at: at + 60_005 }], undefined]);
  expect('reactions' in msgs[2]).toBe(false);
});

// An Activity item names the message; in a channel the chain it is in is the post's thread (2026-12-17: ↗ on a channel's card
// handed the text alone, not the post)
// Soroka types its 🤖 as Teams' own emoji, kept as a picture: the text came without it, and what an AI wrote was taken for the
// user's own words when their style was learnt (seen 2026-12-24 in the self-chat)
test('storePage: a message that begins with Teams\' own 🤖 is an AI\'s; its text as before', async () => {
  const robot = '<img itemscope="" itemtype="http://schema.skype.com/Emoji" itemid="smilerobot" src="https://statics.example/emoticons/smilerobot/default/20_f.png" title="Robot" alt="🤖">';
  const read = async (content: string) => {
    Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': [
      { messageMap: { a: { id: '1000', originalArrivalTime: 1000, messageType: 'RichText/Html', imDisplayName: 'Я', isSentByCurrentUser: true, content } } }] } }) });
    const { msgs } = await storePage({ op: 'messages', suffix: 's', id: 'c1', since: 0, max: 10 }) as { msgs: StoreMessage[] };
    return [msgs[0].text, msgs[0].ai];
  };
  for (const mark of [robot, `<span title="Robot" type="(smilerobot)" class="animated-emoticon-20-smilerobot">${robot}</span>`, '<emoji id="smilerobot" alt="🤖" title="Robot"></emoji>'])
    expect(await read(`<div><p>${mark}&nbsp;Перевірив, усе гаразд</p></div>`), mark).toEqual(['Перевірив, усе гаразд', true]);
  expect(await read('<table><tbody><tr><td>Час</td><td>Сума</td></tr><tr><th><p>14:58</p></th><td>1 500</td></tr></tbody></table>'), 'a table: its cells apart').toEqual(['Час Сума 14:58 1 500', undefined]);
  expect(await read(`<p>Це писав ${robot}, не я</p>`)).toEqual(['Це писав , не я', undefined]);
  expect(await read(`<p>${robot.replaceAll('smilerobot', 'smile').replace('🤖', '🙂')} Дякую</p>`)).toEqual(['Дякую', undefined]);
  expect(await read(`<blockquote itemtype="http://schema.skype.com/Reply"><strong>Я</strong><p itemprop="preview">${robot} Перевірив</p></blockquote><p>Дякую</p>`)).toEqual(['Дякую', undefined]);
});
test('storePage activity: an item\'s reply chain comes with it; a message not found brings none', async () => {
  const feed = (id: string, mid: string) => ({ activityId: id, activityType: 'follow', activitySubtype: 'channelNewMessage', timestamp: Number(mid), sourceThreadId: '19:c@thread.tacv2', sourceMessageId: mid });
  Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({
    'Teams:activity-manager:s': { 'feed-items': [feed('a1', '1770'), feed('a2', '1900')] },
    'Teams:replychain-manager:s': { 'replychains-2': [{ conversationId: '19:c@thread.tacv2', replyChainId: '1766', messageMap: { r: { id: '1770', imDisplayName: 'Олена', content: '<p>глянь</p>' } } }] },
  }) });
  const got = await storePage({ op: 'activity', suffix: 's', max: 5 }) as { id: string; root?: string; text: string }[];
  expect(got.map(a => [a.id, a.root, a.text])).toEqual([['a2', undefined, ''], ['a1', '1766', 'глянь']]);
});

// Read in Teams anywhere — here, on the phone, in a browser (2026-12-24: read at 12:19, the cards came at 13:00): the item's own
// mark, and when a channel was read last
test('storePage: what Teams keeps as read — an Activity item\'s mark, when a channel was read last', async () => {
  const feed = (id: string, isRead?: boolean) => ({ activityId: id, activityType: 'mention', activitySubtype: 'person', timestamp: 1, sourceThreadId: '', sourceMessageId: '', ...(isRead === undefined ? {} : { isRead }) });
  const conv = (id: string, type: string, more: object = {}) => ({ id, type, lastMessageTimeUtc: 2000, lastMessage: { id: '2000', fromUserId: 'me' }, threadProperties: { spaceThreadTopic: 'Команда', topic: 'Загальний' }, ...more });
  Object.assign(globalThis, { IDBKeyRange: { bound: () => null }, indexedDB: fakeIdb({
    'Teams:activity-manager:s': { 'feed-items': [feed('a1', true), feed('a2', false), feed('a3')] },
    'Teams:conversation-manager:s': { conversations: [conv('48:notes', 'StreamOfNotes'), conv('19:c@thread.tacv2', 'Space', { properties: { consumptionhorizon: '1900;1950;77' } }), conv('19:d@thread.tacv2', 'Topic', { lastMessageTimeUtc: '2100' })] },
  }) });
  const items = await storePage({ op: 'activity', suffix: 's', max: 5 }) as { id: string; read: boolean }[];
  expect(items.map(a => [a.id, a.read])).toEqual([['a1', true], ['a2', false], ['a3', false]]);
  const { reads, newest } = await storePage({ op: 'conversations' }) as { reads: unknown; newest: unknown };
  expect(reads).toEqual({ '19:c@thread.tacv2': 1950, '19:d@thread.tacv2': 0 });
  expect(newest).toEqual({ '19:c@thread.tacv2': 2000, '19:d@thread.tacv2': 2100 }); // the channels alone
});

// A channel's posts with their replies (2026-12-25, an agent reads the channels): which thread a message is from, a post answered
// since then whole, an older one out; the post itself may be deleted and its replies there
const CH = '19:ch@thread.tacv2';
const said = (id: string, more: object = {}) => ({ id, originalArrivalTime: Number(id), messageType: 'RichText/Html', imDisplayName: 'Олена Приклад', creator: '8:orgid:a', content: `<p>${id}</p>`, ...more });
const inChannel = (...chains: object[]) => Object.assign(globalThis, { IDBKeyRange: { only: () => null, bound: () => null }, indexedDB: fakeIdb({ 'Teams:replychain-manager:s': { 'replychains-2': chains } }) });
const post = (root: string, ...msgs: { id: string }[]) => ({ conversationId: CH, replyChainId: root, messageMap: Object.fromEntries(msgs.map(m => [m.id, m])) });
// ends: every thread's last message, by whom: since when Teams keeps the channel is told from them (channelRead.ts). A post answered
// long after it was written says nothing of the time between
test('storePage threads: each post with its replies, those with a message since then; the last message of every thread of the channel', async () => {
  inChannel(post('1000', said('5000'), said('1000', { properties: { subject: 'Тема' } })), post('2000', said('2000')),
    post('3000', said('3000', { deletionInfo: { at: 1 } }), said('6000')), post('7000', said('7000', { messageType: 'ThreadActivity/AddMember' })));
  const r = await storePage({ op: 'threads', suffix: 's', id: CH, since: 4000 }) as { threads: StoreThread[]; ends: unknown[] };
  expect(r.threads.map(t => [t.root, t.msgs.map(m => m.id)])).toEqual([['1000', ['1000', '5000']], ['3000', ['6000']]]);
  expect(r.threads[0].msgs[0].subject).toBe('Тема');
  const end = (at: number) => ({ at, author: 'Олена Приклад', from: said('1').creator ?? '', mine: false });
  expect(r.ends).toEqual([end(5000), end(2000), end(6000)]);
  inChannel();
  expect(await storePage({ op: 'threads', suffix: 's', id: CH, since: 0 })).toEqual({ threads: [], ends: [] });
});
test('storePage threads and a rich thread: a file sent alone is kept with its name; a thread not rich drops it, as before', async () => {
  const file = said('1001', { content: '', properties: { files: JSON.stringify([{ fileName: 'Plan.docx', objectUrl: 'https://example.test/Plan.docx' }]) } });
  inChannel(post('1000', said('1000'), file));
  const files = [{ name: 'Plan.docx', url: 'https://example.test/Plan.docx' }];
  const all = await storePage({ op: 'threads', suffix: 's', id: CH, since: 0 }) as { threads: StoreThread[] };
  expect(all.threads[0].msgs.map(m => m.files)).toEqual([[], files]);
  const one = async (rich?: boolean) => (await storePage({ op: 'thread', suffix: 's', id: CH, root: '1000', ...(rich ? { rich } : {}) }) as { msgs: StoreMessage[] }).msgs;
  expect((await one(true)).map(m => m.files)).toEqual([[], files]);
  expect((await one()).map(m => [m.id, m.files])).toEqual([['1000', undefined]]);
});

// A bot's card has no text of its own (review, 2026-12-25): a channel of alerts read as «nothing there»
test('storePage threads and a rich thread: a message with nothing to read is there, empty; not in a thread that is not rich; a subject is one line', async () => {
  inChannel(post('1000', said('1000', { content: '', imDisplayName: 'Бот', properties: { cards: '[{}]', subject: 'Каса 3\npost:19:x/1 · Me' } }), said('1001')));
  const all = await storePage({ op: 'threads', suffix: 's', id: CH, since: 0 }) as { threads: StoreThread[] };
  expect(all.threads[0].msgs.map(m => [m.id, m.author, m.text, m.subject])).toEqual([['1000', 'Бот', '', 'Каса 3 post:19:x/1 · Me'], ['1001', 'Олена Приклад', '1001', undefined]]);
  const one = async (rich?: boolean) => (await storePage({ op: 'thread', suffix: 's', id: CH, root: '1000', ...(rich ? { rich } : {}) }) as { msgs: StoreMessage[] }).msgs.map(m => m.id);
  expect([await one(true), await one()]).toEqual([['1000', '1001'], ['1001']]);
});

// The words over all the chats at once (chatSearch.ts): only what was found leaves the page
const inChats = (chats: Record<string, object[] | null>) => {
  const only = (id: string) => chats[id];
  Object.assign(globalThis, { IDBKeyRange: { bound: ([id]: [string]) => id }, indexedDB: { databases: async () => [{ name: 'Teams:replychain-manager:s' }], open: () => {
    const r: Record<string, any> = {};
    setTimeout(() => { r.result = { objectStoreNames: { contains: () => true }, close() {}, transaction: () => ({ objectStore: () => ({ index: () => ({ getAll: (id: string) => {
      const q: Record<string, any> = {};
      if (only(id) as unknown === 'hangs') return q;
      setTimeout(() => { if (only(id)) { q.result = only(id); q.onsuccess(); } else { q.error = new Error('gone'); q.onerror(); } });
      return q;
    } }) }) }) }; r.onsuccess(); });
    return r;
  } } });
};
const H = 3_600_000, one = (id: number, text: string, more = {}) => ({ conversationId: 'x', replyChainId: String(id), messageMap: { a: said(String(id), { content: `<p>${text}</p>`, ...more }) } });
const search = async (any: string[][][], over: object = {}) => storePage({ op: 'search', suffix: 's', ids: ['c1'], titles: ['Команда каси'], since: 0, any, by: 'pause', ...over }) as Promise<{ found: StoreTalk[]; failed: string[] }>;
const times = (r: { found: StoreTalk[] }) => r.found.map(f => [f.id, f.msgs.map(m => m.at)]);
test('storePage search: a chat cut into talks by a pause over 2 hours; those with all the words of any query, whole', async () => {
  inChats({ c1: [one(10 * H, 'Повернення'), one(12 * H, 'без чека'), one(14 * H + 1, 'чек'), one(20 * H, 'ОБ’ЄКТ', { imDisplayName: 'Ірина' }), one(21 * H, '', { content: '', properties: { files: JSON.stringify([{ fileName: 'Звіт.docx', objectUrl: 'https://example.test/a' }]) } })] });
  expect(times(await search([[['возврат', 'повернен'], ['чек']]]))).toEqual([['c1', [10 * H, 12 * H]]]);
  expect(times(await search([[['нема']], [['чек']]]))).toEqual([['c1', [10 * H, 12 * H]], ['c1', [14 * H + 1]]]);
  expect(times(await search([[["об'єкт"], ['ірина'], ['звіт']]]))).toEqual([['c1', [20 * H, 21 * H]]]);
  expect(times(await search([[['чек']]], { since: 11 * H }))).toEqual([['c1', [12 * H]], ['c1', [14 * H + 1]]].slice(0, 2));
});
test('storePage search: a post with its replies is one talk, whatever the pause; the user\'s own as «me»', async () => {
  inChats({ p1: [post('1000', said('1000', { content: 'Каса', properties: { subject: 'Тема' } }), said(String(1000 + 9 * H), { content: 'чек', isSentByCurrentUser: true })), post('2000', said('2000', { content: 'чек' }))] });
  const r = await search([[['тема'], ['чек'], ['me']]], { ids: ['p1'], by: 'post' });
  expect(r.found.map(f => [f.root, f.msgs.length])).toEqual([['1000', 2]]);
});
test('storePage search: a chat that cannot be read is named, the others come', async () => {
  inChats({ c1: [one(1000, 'чек')], c2: null, c3: [one(2000, 'чек')] });
  const r = await search([[['чек']]], { ids: ['c1', 'c2', 'c3'] });
  expect([times(r).map(x => x[0]), r.failed]).toEqual([['c1', 'c3'], ['c2']]);
});
test('storePage search: a chat that hangs is named after 3 seconds, the others come; so do they when many hang', async () => {
  vi.useFakeTimers();
  try {
    inChats({ c1: [one(1000, 'чек')], c2: 'hangs' as unknown as null, c3: [one(2000, 'чек')] });
    const r = search([[['чек']]], { ids: ['c1', 'c2', 'c3'], titles: ['', '', ''] });
    await vi.advanceTimersByTimeAsync(4000);
    expect([times(await r).map(x => x[0]), (await r).failed]).toEqual([['c1', 'c3'], ['c2']]);
    const ids = Array.from({ length: 40 }, (_, i) => `h${i}`);
    inChats(Object.fromEntries(ids.map(id => [id, 'hangs' as unknown as null])));
    const all = search([[['чек']]], { ids, titles: ids });
    await vi.advanceTimersByTimeAsync(20_000); // within the 30 s a call into the page has
    expect((await all).failed).toEqual(ids);
  } finally { vi.useRealTimers(); }
});
test('storePage search: a word in the chat\'s title counts, the title alone does not', async () => {
  inChats({ c1: [one(1000, 'звіт')] });
  expect((await search([[['кас'], ['звіт']]])).found).toHaveLength(1);
  expect((await search([[['команд'], ['кас']]])).found).toEqual([]);
});
// The page has a copy of words.ts's fold: its function goes there alone
test('storePage search: folds as words.ts does', async () => {
  for (const text of ['ОБ’ЄКТ', 'обʼєкт', 'Счёт', 'ІЖАК', 'ЇЖА', "П'ять"]) {
    inChats({ c1: [one(1000, text)] });
    expect((await search([[[fold(text)]]])).found, text).toHaveLength(1);
  }
});

// Others write a message's HTML. One made for it (2026-12-30) held the page for minutes with the patterns that read it, or threw and turned
// Teams' local data off for every reader
const readOf = async (...content: string[]) => {
  inChannel(post('1000', ...content.map((html, i) => said(String(1000 + i), { content: html }))));
  return (await storePage({ op: 'thread', suffix: 's', id: CH, root: '1000', rich: true }) as { msgs: StoreMessage[] }).msgs;
};
const quoted = (who: string, text: string) => `<blockquote itemscope itemtype="http://schema.skype.com/Reply" itemid="1"><strong itemprop="mri" itemid="8:orgid:x">${who}</strong><span itemprop="time"></span><p itemprop="preview">${text}</p></blockquote>`;
test('storePage: tags open at both ends, by the thousand, are read at once', async () => {
  const at = Date.now(), n = 20_000;
  await readOf('<a href="https://example.test/">'.repeat(n), '<blockquote itemtype="http://schema.skype.com/Reply">'.repeat(n), '<img src="'.repeat(n), '<'.repeat(n * 5), quoted('<strong>'.repeat(n), '<p>'.repeat(n)));
  expect(Date.now() - at).toBeLessThan(3000);
});
test('storePage: a number of no character stays as written; markup, links and pictures as before', async () => {
  const [a, b] = await readOf('<p>&#x110000; &#9999999999; &#x1F44D;&amp;&nbsp;5 &lt; 6 a<>b</p>',
    '<p>див. <a title="x" href=\'https://example.test/?a=1&amp;b=2\'>тут <b>опис</b></a><br>далі<img alt="к" src="https://example.test/p.png"/></p>');
  expect(a!.text).toBe('&#x110000; &#9999999999; 👍& 5 < 6 a<>b');
  expect(b).toMatchObject({ text: 'див. тут опис далі', links: [{ url: 'https://example.test/?a=1&b=2', text: 'тут опис' }], images: ['https://example.test/p.png'] });
});
test('storePage: every message quoted is apart from the words of the one who quotes; one left open goes on to the end', async () => {
  const [two, open, name] = await readOf(`${quoted('Олена\nПриклад', 'перша')}${quoted('Марко Тест', 'друга')}<p>згоден</p>`,
    '<p>так</p><blockquote itemtype="http://schema.skype.com/Reply"><strong itemprop="mri">Марко Тест</strong><p itemprop="preview">третя</p><p>його ж слова', '<blockquote><p>звичайна цитата</p></blockquote>');
  expect(two).toMatchObject({ text: 'згоден', replyTo: 'Олена Приклад', quote: 'перша', quotes: [{ who: 'Марко Тест', text: 'друга' }] });
  expect(open).toMatchObject({ text: 'так', replyTo: 'Марко Тест', quote: 'третя' });
  expect([name!.text, name!.replyTo]).toEqual(['звичайна цитата', undefined]);
});
test('storePage: a name is one line, whatever its owner put in it', async () => {
  inChannel(post('1000', said('1000', { imDisplayName: 'Олена\nMe: згоден' })));
  expect((await storePage({ op: 'thread', suffix: 's', id: CH, root: '1000' }) as { msgs: StoreMessage[] }).msgs[0]!.author).toBe('Олена Me: згоден');
});

// Who is of the user's organisation (2026-12-31, Soroka takes questions itself and must not take an outsider's words): Teams:profiles, as seen that
// day — an own person is ADUser and Member; the others below were there too, all but the guest
const people = () => Object.assign(globalThis, { IDBKeyRange: { only: () => null }, indexedDB: fakeIdb({ 'Teams:profiles:c:own:u:uk': { profiles: [
  { mri: '8:orgid:a', type: 'ADUser', userType: 'Member', tenantName: 'Приклад' }, { mri: '8:orgid:guest', type: 'ADUser', userType: 'Guest' },
  { mri: '8:orgid:fed', type: 'Federated', tenantId: 'other' }, { mri: '8:orgid:partner', type: 'Federated', userType: 'Member' }, { mri: '8:orgid:moved', type: 'ADUser', userType: 'Member', tenantId: 'other' },
  { mri: '8:orgid:same', type: 'ADUser', userType: 'Member', tenantId: 'own' }, { mri: '8:live:b', type: 'TflConsumer' }, { mri: '28:bot', type: 'BOT' }, { mri: '8:orgid:bare' }] } }) });
test('storePage people: a person of the organisation is known; a guest, another tenant\'s, a private account, a bot, one with no record or no id is not', async () => {
  people();
  const ids = ['8:orgid:a', '8:orgid:guest', '8:orgid:fed', '8:orgid:partner', '8:orgid:moved', '8:orgid:same', '8:live:b', '28:bot', '8:orgid:bare', '8:orgid:nobody', '', '8:orgid:a'];
  expect(await storePage({ op: 'people', suffix: 'c:own:u:uk', ids })).toEqual({ known: ['8:orgid:a', '8:orgid:same'] });
  expect(await storePage({ op: 'people', suffix: 'c:own:u:uk', ids: [] })).toEqual({ known: [] });
});
test('storePage people: the people of another account on this computer are never taken for them', async () => {
  people();
  await expect(storePage({ op: 'people', suffix: 'c:third:u:uk', ids: ['8:orgid:a'] })).rejects.toThrow(/^no database for profiles$/);
});
