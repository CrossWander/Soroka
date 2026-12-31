// teams.openAt against a stand-in of Teams' page: chatById as Teams' own notifications call it. Right after a load Teams may
// not take it (2026-12-18, recorded: the chat came by the list's click 6.7 s on, past the quick view's 8 s), and a chat that
// comes into sight then is told in the log as Soroka's only when it is the one Soroka opened.
import { beforeEach, expect, test, vi } from 'vitest';
import { attach, openAt, openChat, openMeeting, openPlace, openPost, shownBy } from '../src/teams';
import { joinById, namedIn } from '../src/teamsCalls';

type Command = { entityCommand: { stateTransition: string } };
let page: { open: string; byId: string[]; deaf: number; presses: number; apart: number; joined: number; links: boolean }; // links: Teams has its command for links; deaf: chatById calls Teams lets pass; apart: windows it opened
// 'new' is a window of its own for Teams while a call's is (callMode.ts), 'flush' the main one (Teams' code, 2026-12-29)
const come = (id: string, o: Command) => { if (o.entityCommand.stateTransition === 'new') page.apart++; else page.open = id; };
const appBar = () => ({ __reactFiber$x: { memoizedProps: { value: { entityCommanding: { chat: {
  chatById: (id: string, o: Command) => { page.byId.push(id); if (page.deaf > 0) page.deaf--; else come(id, o); } },
  channel: { channelMessagesById: (id: string, o: Command) => come(id, o) },
  calendar: { openCalendarSurface: (_id: string, c: Command['entityCommand']) => come('calendar', { entityCommand: c }) }, ...(page.links && { deepLink: { executeDeepLinkFromUrl: (url: string, _from: unknown, c: Command['entityCommand']) => come(url, { entityCommand: c }) } }) } } }, return: null } });
const HEADER = '[id^="chat-header-"]';
const JOIN = '[data-tid="chat-join-button"]';
const join = { click: () => { page.joined++; }, scrollIntoView() {}, closest: () => null, getBoundingClientRect: () => ({ x: 1108, y: 98, width: 128, height: 32 }) };
const doc = {
  querySelector: (s: string) => (s === '[data-tid="app-bar-wrapper"]' ? appBar() : s.startsWith(HEADER) ? { id: `chat-header-${page.open}` } : s.startsWith(JOIN) ? join : null),
  querySelectorAll: (s: string) => (s.startsWith(HEADER) ? [{ id: `chat-header-${page.open}` }] : s.startsWith(JOIN) ? [join] : []),
};
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: async () => { page.presses++; } } } as never);
Object.assign(globalThis, { document: doc });
beforeEach(() => { page = { open: 'X', byId: [], deaf: 0, presses: 0, apart: 0, joined: 0, links: true }; });

test("a chat command Teams lets pass is given again soon, before any click in the list", async () => {
  page.deaf = 1;
  const at = Date.now();
  await openAt({ id: 'P', title: 'Тема' });
  expect([page.byId, page.open, page.presses]).toEqual([['P', 'P'], 'P', 0]);
  expect(Date.now() - at).toBeLessThan(2500); // not 5 s for the first
});

test('a chat and a post come in the main window, never in one of their own', async () => {
  await openAt({ id: 'P', title: 'Тема' });
  expect([page.open, page.apart, page.byId]).toEqual(['P', 0, ['P']]);
  expect([await openPost('C', '1'), page.open, page.apart]).toEqual([true, 'C', 0]);
});

test("the taskbar's tasks: the calendar, a new chat and a new meeting come in the main window; without Teams' command it is told", async () => {
  const at: string[] = [];
  for (const place of ['calendar', 'chat', 'meeting'] as const) { expect(await openPlace(place)).toBe(true); at.push(page.open); }
  expect([at, page.apart]).toEqual([['calendar', 'https://teams.microsoft.com/l/chat/0/0?users=', 'https://teams.microsoft.com/l/meeting/new'], 0]);
  page.links = false;
  expect(await openPlace('chat')).toBe(false);
});

// 2026-12-31: a meeting's link loaded Teams anew, 9 s to its join screen
test("a meeting's link: its join screen by Teams' own command; without the command it is told", async () => {
  expect([await openMeeting('/l/meetup-join/19:meeting_A@thread.v2/0?context=%7B%7D'), page.open]).toEqual([true, 'https://teams.microsoft.com/l/meetup-join/19:meeting_A@thread.v2/0?context=%7B%7D']);
  page.links = false;
  expect(await openMeeting('/meet/1?p=x')).toBe(false);
});

// while a chat's tabs load, one lies over Join for a frame (2026-12-29, measured: 16 ms): the mouse pressed «Whiteboard» and no call came
test("a meeting's Join is pressed by its own click, not by the mouse", async () => {
  expect([await joinById('P'), page.open, page.joined, page.presses]).toEqual([true, 'P', 1, 0]);
});

// The scan of 2026-12-30: the longest title found anywhere in the toast's text was opened, whoever made that meeting
test('a meeting whose toast is gone: the only chat titled as a line of it; a part of the text, or one of two alike, is none', () => {
  const chat = (id: string, title: string, type = 'meeting') => ({ id, title, type });
  const lines = ['Щоденна', 'Іван Петренко'];
  expect(namedIn(lines, [chat('1', 'Щоденна'), chat('2', 'Щоденн'), chat('3', 'Іван Петренко', 'oneOnOne'), chat('4', '')])?.id).toBe('1');
  expect(namedIn(lines, [chat('1', 'Щоденна'), chat('2', 'Щоденна')])).toBeUndefined();
  expect(namedIn(['Планування: Щоденна'], [chat('1', 'Щоденна')])).toBeUndefined();
});

test("a chat in sight is Soroka's in the log only when it is the one Soroka opened", async () => {
  await openAt({ id: 'P', title: 'Тема' });
  expect([shownBy('P', 0), shownBy('X', 0), shownBy('X', Date.now())]).toEqual(['Soroka', 'Teams itself', 'the user']);
  expect(shownBy('P', Date.now() + 1, Date.now() + 2)).toBe('the user'); // back to it by a click of theirs (2026-12-31)
});

test("a chat that does not open: the error, which goes to the log too, has no name in it", async () => {
  vi.useFakeTimers();
  attach({ getURL: () => 'https://teams.cloud.microsoft/', debugger: { isAttached: () => true, attach() {}, sendCommand: async () => {} },
    executeJavaScript: async (code: string) => (code.includes('scrollIntoView') ? { x: 1, y: 1 } : code.includes('data-item-type')) } as never); // its row in the list is pressed, nothing comes
  const said = openChat({ id: 'Q', title: 'Олена Приклад' }).catch(e => e.message);
  await vi.advanceTimersByTimeAsync(60_000);
  vi.useRealTimers();
  expect(await said).toBe('the chat did not open');
});
