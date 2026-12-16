// The compact call view's rules (src/compact.ts): tucked at a screen edge as the user's NeonTunes player does (threshold
// max(40 px, 16% of the card), a 32 px strip), the cards' stack standing above it, and the share's state as the view shows it.
// A screen of 1920×1040; the window 384×150 is the card 360×126 with its transparent margin (PAD).
import { expect, test } from 'vitest';
import { cardFloor, shareEnded, shareShown, speakerHold, tuck, tucked, untucked } from '../src/compact';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const none = { left: false, right: false };
const w = (x: number, y: number) => ({ x, y, width: 384, height: 150 });

test('tuck: past the right edge by the threshold', () => {
  expect(tuck(w(1606, 500), area, none)).toBe('right'); // hidden 58 ≥ 57.6
  expect(tuck(w(1605, 500), area, none)).toBe(null); // hidden 57
});
test('tuck: past the left edge by the threshold', () => {
  expect(tuck(w(-70, 500), area, none)).toBe('left');
  expect(tuck(w(-69, 500), area, none)).toBe(null);
});
test('tuck: another display past the edge', () => expect(tuck(w(1606, 500), area, { left: false, right: true })).toBe(null));
test('tuck: a narrow card needs 40 px', () => { // the window 224 wide: the card 200, 16% = 32 < 40
  expect(tuck({ x: 1920 + 40 - 212, y: 0, width: 224, height: 150 }, area, none)).toBe('right');
  expect(tuck({ x: 1920 + 39 - 212, y: 0, width: 224, height: 150 }, area, none)).toBe(null);
});
test('tucked: the strip, clamped top and bottom', () => {
  expect(tucked('right', w(1700, 1000), area)).toEqual({ x: 1876, y: 906, width: 384, height: 150 });
  expect(tucked('left', w(-100, -50), area)).toEqual({ x: -340, y: -8, width: 384, height: 150 });
});
test('tucked: keeps the strip for a new width', () => {
  expect(tucked('right', { x: 1876, y: 300, width: 300, height: 150 }, area).x).toBe(1876);
  expect(tucked('left', { x: -340, y: 300, width: 300, height: 150 }, area).x).toBe(-256); // the card 276: 32 of it on screen
});
test('untucked: the card pulled fully onto the screen', () => expect(untucked(w(1606, 500), area)).toEqual({ x: 1548, y: 500, width: 384, height: 150 }));
test('cardFloor', () => {
  const box = (x: number, y: number) => ({ x, y, width: 360, height: 118 });
  expect(cardFloor(area, 392, 300, null)).toBe(1040);
  expect(cardFloor(area, 392, 300, box(1544, 906))).toBe(906); // in the corner
  expect(cardFloor(area, 392, 300, box(1544, 100))).toBe(1040); // high in the column, clear of the stack
  expect(cardFloor(area, 392, 300, box(100, 906))).toBe(1040); // outside the column
  expect(cardFloor(area, 392, 300, box(1888, 906))).toBe(906); // tucked right: its strip counts
  expect(cardFloor(area, 392, 300, box(-328, 906))).toBe(1040); // tucked left
  expect(cardFloor(area, 392, 300, box(2000, 906))).toBe(1040); // on another screen
});
test('shareShown: the page, or the hint right after a pick', () => {
  expect(shareShown(true, 0, 99_999)).toBe(true);
  expect(shareShown(false, 1000, 5999)).toBe(true);
  expect(shareShown(false, 1000, 6000)).toBe(false);
  expect(shareShown(null, 0, 99_999)).toBe(false);
});
// Teams' "… is speaking" goes between a speaker's words: the card held the last one, not rebuilt at each pause (2026-12-16)
test('speakerHold: the last speaker stays through a pause, then goes', () => {
  const speaker = speakerHold(3000);
  expect(speaker('Олена', 1000)).toBe('Олена');
  expect(speaker('', 2000)).toBe('Олена');
  expect(speaker('', 3999)).toBe('Олена');
  expect(speaker('', 4000)).toBe('');
  expect(speaker('Петро', 4500)).toBe('Петро'); // another one at once
  expect(speakerHold(3000)('', 0)).toBe(''); // nobody yet
});
test('shareEnded: an unknown state is no end', () => {
  expect(shareEnded(true, false)).toBe(true);
  expect(shareEnded(true, null)).toBe(false);
  expect(shareEnded(false, false)).toBe(false);
  expect(shareEnded(null, false)).toBe(false);
});
