import { expect, test } from 'vitest';
import { handsOff } from '../src/teamsCalls';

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
