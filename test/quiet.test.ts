// quiet(): Teams' "Do not disturb", the tray's hour (state.quietUntil) and the quiet hours; what waits for it waits for each.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ settings: { quietFrom: '', quietTo: '', quietDnd: false }, state: { quietUntil: 0 } }));
vi.mock('../src/base', () => ({ settings: h.settings, state: h.state, log: () => {} }));
const { quiet } = await import('../src/filters');

const at = (hh: number, mm = 0) => new Date(2026, 11, 4, hh, mm);
afterEach(() => { vi.useRealTimers(); h.state.quietUntil = 0; Object.assign(h.settings, { quietFrom: '', quietTo: '' }); });

test("quiet: the tray's hour holds until its end, not at it; 0 is off; the quiet hours still count", () => {
  vi.useFakeTimers();
  h.state.quietUntil = at(16).getTime();
  const seen = [at(15), at(16), at(16, 1)].map(d => { vi.setSystemTime(d); return quiet(); });
  expect(seen).toEqual([true, false, false]);
  h.state.quietUntil = 0;
  vi.setSystemTime(at(15));
  expect(quiet()).toBe(false);
  Object.assign(h.settings, { quietFrom: '14:00', quietTo: '16:00' });
  expect(quiet()).toBe(true);
});
