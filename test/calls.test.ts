import { expect, test, vi } from 'vitest';
import { handsOff, setIncomingVideo, netDropped, leftByHangup, leftToSettings, endLook, joins, earlyWindow, netLine } from '../src/teamsCalls';
import { missedCalls, toActivity } from '../src/storeMap';
import type { StoreCall } from '../src/storePage';

// The weak-connection switch opens Teams' "More" and "View" menus in the call window: never while the user is at it there
// (the window in focus and shown, or a key or click in it within 15 s); minimized or behind other programs it may.
test('the call window under the user\'s hands is left alone', () => {
  const now = 100_000;
  expect(handsOff({ now, inputAt: 0, focused: false, minimized: false })).toBe(true);
  expect(handsOff({ now, inputAt: 0, focused: true, minimized: false })).toBe(false);
  expect(handsOff({ now, inputAt: 0, focused: true, minimized: true })).toBe(true);
  expect(handsOff({ now, inputAt: now - 5_000, focused: false, minimized: false })).toBe(false);
  expect(handsOff({ now, inputAt: now - 16_000, focused: false, minimized: false })).toBe(true);
});

// A network drop in the call turns others' video off once it is back, but not for the rest of the call: the user's hands on
// the window held it, and 2 minutes on it is past
test('a network drop counts for 2 minutes, in this call only', () => {
  const since = 1_000_000;
  expect(netDropped(0, since, since + 5_000)).toBe(false); // none
  expect(netDropped(since - 1, since, since + 5_000)).toBe(false); // before the call
  expect(netDropped(since + 10_000, since, since + 60_000)).toBe(true);
  expect(netDropped(since + 10_000, since, since + 131_000)).toBe(false);
});

// Review minor of 2026-12-04: Teams' switch for others' video opens two menus, ~3 s or more on a slow page; given up at 5 s,
// the switch still went on in the page: others' video off, no card, no way back offered
test('others\' video switched on a slow page is waited for', async () => {
  vi.useFakeTimers();
  const page = { executeJavaScript: () => new Promise(r => setTimeout(() => r('off'), 6_000)) };
  const r = setIncomingVideo(page as never, 'off').catch((e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(7_000);
  vi.useRealTimers();
  expect(await r).toBe('off');
});

const NOW = new Date(2026, 11, 5, 15, 0).getTime();
const iso = (h: number, m: number, d = 5) => new Date(2026, 11, d, h, m).toISOString();
const ME = '8:orgid:0000-me', HER = '8:orgid:aaaa-1';
const C = (o: Partial<StoreCall> = {}): StoreCall => ({ id: 'c1', at: iso(14, 19), state: 'Missed', direction: 'Incoming', kind: 'TwoParty',
  from: HER, to: ME, name: 'Олена Приклад', thread: '', ...o });
const CHATS = [{ id: '19:0000-me_aaaa-1@unq.gbl.spaces' }, { id: '19:grp@thread.v2' }];

test('a missed call: a card with the one-on-one chat; a group call with its thread', () => {
  expect(missedCalls([C()], CHATS, [], NOW)).toEqual([{ ids: ['c1'], name: 'Олена Приклад', chatId: '19:0000-me_aaaa-1@unq.gbl.spaces', times: ['14:19'], at: Date.parse(iso(14, 19)), kind: 'TwoParty' }]);
  expect(missedCalls([C({ thread: '19:grp@thread.v2', kind: 'MultiParty' })], CHATS, [], NOW)[0].chatId).toBe('19:grp@thread.v2');
  expect(missedCalls([C({ from: '8:orgid:bbbb-2' })], CHATS, [], NOW)[0].chatId).toBe(''); // no chat with them: the card opens Teams
});
test('an Activity item keeps its time: the bell\'s list shows when it came', () => {
  expect(toActivity([{ id: 'a', type: 'mention', subtype: 'person', at: 1234, thread: '19:c@thread.tacv2', author: 'Олена Приклад', text: 'глянь' }], () => 'Загальний')[0].at).toBe(1234);
});
test('no card: declined, accepted, outgoing, told already, over a day old', () => {
  for (const c of [C({ state: 'Declined' }), C({ state: 'Accepted' }), C({ direction: 'Outgoing' }), C({ at: iso(14, 59, 4) })])
    expect(missedCalls([c], CHATS, [], NOW)).toEqual([]);
  expect(missedCalls([C()], CHATS, ['c1'], NOW)).toEqual([]);
});
test('no cards for calls before the first look', () => { // state.missedFrom: a new install brings no day of old calls
  expect(missedCalls([C()], CHATS, [], NOW, new Date(2026, 11, 5, 14, 20).getTime())).toEqual([]);
  expect(missedCalls([C()], CHATS, [], NOW, new Date(2026, 11, 5, 14, 0).getTime())).toHaveLength(1);
});
test('a call accepted later with the same person takes the card back', () => {
  const back = C({ id: 'c2', at: iso(14, 30), state: 'Accepted', direction: 'Outgoing', from: ME, to: HER }); // the user called back
  expect(missedCalls([C(), back], CHATS, [], NOW)).toEqual([]);
  expect(missedCalls([C(), C({ id: 'c2', at: iso(14, 21), state: 'Accepted' })], CHATS, [], NOW)).toEqual([]); // she called again, answered
  expect(missedCalls([C(), { ...back, at: iso(14, 0) }], CHATS, [], NOW)).toHaveLength(1); // before the missed one: no
  expect(missedCalls([C({ thread: 'g' }), C({ id: 'c2', at: iso(14, 40), state: 'Accepted', thread: 'g', from: '8:orgid:cccc-3' })], CHATS, [], NOW)).toEqual([]);
});
test('two missed calls from one person: one card with both times; Teams\' seven-digit seconds', () => {
  const two = missedCalls([C({ id: 'c2', at: iso(14, 25) }), C()], CHATS, [], NOW);
  expect(two.map(m => [m.ids, m.times, m.at])).toEqual([[['c1', 'c2'], ['14:19', '14:25'], Date.parse(iso(14, 25))]]);
  const seven = missedCalls([C({ at: '2026-12-05T12:19:02.3671898Z' })], CHATS, [], Date.parse('2026-12-05T13:00:00Z'));
  expect(seven[0].times).toEqual([new Date(Date.parse('2026-12-05T12:19:02.367Z')).toTimeString().slice(0, 5)]);
});

// The user's own "Leave" in Teams' call bar, and Teams on the chat after it: the call is over for them, whatever Teams still
// keeps in the page (2026-12-10: the daily left by the user, the last one in it; the call window stood over its chat)
test('the user left with Teams\' hang-up', () => {
  const place = { away: true, at: '/', hist: 6, pip: false, hangup: '', tids: '', press: 'hangup-button < ubar-horizontal-end < ubar-toolbar-wrapper', ui: '', settings: false };
  expect(leftByHangup(place)).toBe(true);
  expect(leftByHangup({ ...place, away: false, ui: 'hangup-button < ubar-horizontal-end' })).toBe(false); // still on the call screen
  expect(leftByHangup({ ...place, away: false })).toBe(true); // Teams' own end screen after a meeting, no chat (2026-12-15)
  expect(leftByHangup({ ...place, ui: 'hangup-button' })).toBe(true); // on the chat, the call's bits still in the page
  expect(leftByHangup({ ...place, away: false, press: 'hangup-main-btn < ubar-horizontal-end < ubar-toolbar-wrapper' })).toBe(true); // a meeting's Leave (2026-12-15)
  expect(leftByHangup({ ...place, press: 'chat-list-item < chat-list' })).toBe(false); // gone to a chat by another way: the plate
  expect(leftByHangup({ ...place, press: '' })).toBe(false);
});
// A test call starts from Teams' settings, and Teams goes back there once it ends: the call is over (2026-12-15: the window
// stood 10 s over the settings)
test('Teams went to its settings after the call', () => {
  const place = { away: false, at: '/', hist: 6, pip: false, hangup: '', tids: '', press: '', ui: '', settings: true };
  expect(leftToSettings(place)).toBe(true);
  expect(leftToSettings({ ...place, ui: 'hangup-button < ubar-horizontal-end' })).toBe(false); // a call's own device settings, in the call
  expect(leftToSettings({ ...place, settings: false })).toBe(false);
});

// A look at the call window's page once its call screen went: Teams' call screen back, the call goes on; only sound, looked
// at again (Teams' end-of-call tone plays a moment after the call: the window stood, 2026-12-10, twice); neither, it is over
test('the end of a call: the call screen, sound only, nothing', () => {
  expect(endLook(true, true)).toBe('on');
  expect(endLook(true, false)).toBe('on');
  expect(endLook(false, true)).toBe('again');
  expect(endLook(false, false)).toBe('over');
});

// The card's buttons that take the call or join the meeting open the call window at once; a reply by message does not
test('the card\'s buttons that join', () => {
  for (const label of ['Прийняти', 'Прийняти з відео', 'Приєднатися', 'Принять', 'Присоединиться', 'Accept', 'Accept with video', 'Join']) expect(joins(label)).toBe(true);
  for (const label of ['Повідомлення', 'Відхилити', 'Закрити', 'Ответить сообщением', '']) expect(joins(label)).toBe(false);
});

// Taken or joined from Soroka's card: the call window at once only when Teams took it — a join that found no chat or no Join
// button leaves Teams' window to show the meeting chat (the 5 s fallback), not a call window around the chats page (final review)
test('earlyWindow: a live call accepted, or a meeting joined; never a join that failed, a decline or a reply by message', () => {
  const o = { reject: false, live: false, meeting: true, label: 'Приєднатися', joined: true };
  expect(earlyWindow(o)).toBe(true);
  expect(earlyWindow({ ...o, joined: false })).toBe(false);
  expect(earlyWindow({ ...o, reject: true })).toBe(false);
  expect(earlyWindow({ ...o, live: true, meeting: false, label: 'Прийняти', joined: false })).toBe(joins('Прийняти'));
  expect(earlyWindow({ ...o, live: true, meeting: false, label: 'Відповісти повідомленням', joined: false })).toBe(false);
});

// The call's incoming traffic for the log: kbit/s per stream since the last look (bytes × 8 / ms), the biggest first,
// streams that brought nothing left out; nothing on the first look, which has no last one
test('netLine: incoming kbit/s per stream since the last look', () => {
  const snap = (b: number[]) => ({ pcs: 1, share: true, streams: [
    { id: '1', kind: 'video', bytes: b[0], w: 640, h: 360, fps: 15 }, { id: '2', kind: 'video', bytes: b[1], w: 1920, h: 1080, fps: 5 },
    { id: '3', kind: 'audio', bytes: b[2], w: 0, h: 0, fps: 0 }, { id: '4', kind: 'video', bytes: b[3], w: 0, h: 0, fps: 0 }] });
  expect(netLine(undefined, snap([0, 0, 0, 7]), 20_000)).toBe(null);
  expect(netLine(snap([0, 0, 0, 7]), snap([975_000, 3_000_000, 150_000, 7]), 20_000))
    .toBe('in 1650 kbit/s: video 1590 (1920×1080@5 1200, 640×360@15 390), audio 60; 1 connection');
  const fresh = { ...snap([975_000, 0, 0, 0]), pcs: 2 }; // a stream new since the last look: no rate yet
  expect(netLine({ pcs: 2, share: false, streams: [] }, fresh, 20_000)).toBe('in 0 kbit/s: video 0, audio 0; 2 connections');
});
