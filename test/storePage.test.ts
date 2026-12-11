import { expect, test } from 'vitest';
import { storePage, type StoreChat } from '../src/storePage';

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
