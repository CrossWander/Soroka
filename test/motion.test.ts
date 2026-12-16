import { expect, test } from 'vitest';
import { motionFrame, motionKind } from '../src/shared/motion';

const call = { x: 900, y: 200, w: 1000, h: 760 }, tray = { x: 1700, y: 1050, w: 24, h: 24 };

test('closing, the button motion fades in 0.15 s where the call window is', () => {
  const f = motionFrame('button', false, 0.15, tray, call);
  expect(f.opacity).toBe(0);
  expect(f.done).toBe(true);
  expect(motionFrame('button', false, 0.05, tray, call).done).toBe(false);
});

test('from the button: a calm spring, settled by 0.5 s, overshoot 2 % at most, corners 12 to 0', () => {
  const button = { x: 400, y: 300, w: 40, h: 40 };
  expect(motionFrame('button', true, 0, button, call).radius).toBe(12);
  let widest = 0;
  for (let t = 0; t <= 0.5; t += 0.01) widest = Math.max(widest, motionFrame('button', true, t, button, call).rect.w);
  expect(widest).toBeLessThanOrEqual(call.w * 1.02);
  const end = motionFrame('button', true, 0.5, button, call);
  expect(end.done).toBe(true);
  expect(end.radius).toBe(0);
});

test('the tray: 0.35 s out of the icon and back into it', () => {
  expect(motionFrame('tray', true, 0.35, tray, call).rect).toEqual(call);
  const back = motionFrame('tray', false, 0.35, tray, call);
  expect(back.rect).toEqual(tray);
  expect(back.done).toBe(true);
});

test('which motion plays', () => {
  expect(motionKind('main', false, true, false)).toBe('main');
  expect(motionKind('main', false, false, true)).toBe('button'); // the main window closed: out of the button pressed
  expect(motionKind('main', false, false, false)).toBe('tray'); // nothing pressed (a call that came in by itself)
  expect(motionKind('button', false, true, false)).toBe('tray');
  expect(motionKind('tray', false, true, true)).toBe('tray');
  expect(motionKind('off', false, true, true)).toBe('off');
  // Windows' animations off: the main window's place is a place, not a motion, and stays; the others play nothing
  expect(motionKind('main', true, true, true)).toBe('main');
  expect(motionKind('main', true, false, true)).toBe('off');
  expect(motionKind('button', true, true, true)).toBe('off');
  expect(motionKind('tray', true, false, false)).toBe('off');
});
