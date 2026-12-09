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
