import { expect, test } from 'vitest';
import { handsOff, leftByHangup, endLook, joins } from '../src/teamsCalls';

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

// The user's own "Leave" in Teams' call bar, and Teams on the chat after it: the call is over for them, whatever Teams still
// keeps in the page (2026-12-10: the daily left by the user, the last one in it; the call window stood over its chat)
test('the user left with Teams\' hang-up', () => {
  const place = { away: true, at: '/', hist: 6, pip: false, hangup: '', tids: '', press: 'hangup-button < ubar-horizontal-end < ubar-toolbar-wrapper', ui: '' };
  expect(leftByHangup(place)).toBe(true);
  expect(leftByHangup({ ...place, away: false })).toBe(false); // still on the call screen
  expect(leftByHangup({ ...place, press: 'chat-list-item < chat-list' })).toBe(false); // gone to a chat by another way: the plate
  expect(leftByHangup({ ...place, press: '' })).toBe(false);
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
