// UI_CSS: Teams' own toasts stay out of sight under Soroka's cards — the toast and its backplate, which draws a call's
// caller photo as its background (2026-12-11) — except for the moment Soroka presses a call's button in one (data-tb-press).
import { expect, test } from 'vitest';
import { UI_CSS } from '../src/teamsUi';

test("Teams' toasts and their backplate (a call's caller photo) are hidden, but while Soroka presses a button in one", () => {
  const rule = UI_CSS.split('}').find(r => r.includes('"notification-wrapper"'))!;
  for (const id of ['notification-wrapper', 'notification-wrapper-backplate'])
    expect(rule, id).toContain(`html:not([data-tb-press]) [data-testid="${id}"]`);
  expect(rule).toContain('visibility: hidden !important; opacity: 0 !important; pointer-events: none !important;');
});
