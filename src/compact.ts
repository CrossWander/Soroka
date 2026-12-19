// The compact call view's rules, apart from Electron so they are tested alone (test/compact.test.ts):
// - tucked at a screen edge as the user's NeonTunes player does (WindowEdgePeek): dropped with max(40 px, 16% of the card)
//   past the left or right edge, where no other screen goes on, it keeps a 32 px strip; its tab brings it back;
// - Soroka's cards (toast.ts) stand above the view while it is in their way;
// - the share's state as the view shows it: Teams' page, or the pick just made (Teams takes a moment to show it);
// - who speaks, held through a pause in their words.
// The window is larger than the card: PAD is the transparent margin the page leaves for the card's shadow.
export type Rect = { x: number; y: number; width: number; height: number };
export type Side = 'left' | 'right';
export const PAD = { left: 12, right: 12, top: 8, bottom: 16 }; // web/mini/App.vue <style> #box padding
export const STRIP = 32, HINT_MS = 5000;

export const card = (win: Rect): Rect =>
  ({ x: win.x + PAD.left, y: win.y + PAD.top, width: win.width - PAD.left - PAD.right, height: win.height - PAD.top - PAD.bottom });
// the window placed so its card is at `c`
const around = (c: Rect, win: Rect): Rect => ({ x: c.x - PAD.left, y: c.y - PAD.top, width: win.width, height: win.height });
const within = (top: number, height: number, area: Rect) => Math.max(area.y, Math.min(top, area.y + area.height - height));

// on a drop: the side to tuck at, if the card went far enough past it and no other screen goes on there
export function tuck(win: Rect, area: Rect, beyond: { left: boolean; right: boolean }): Side | null {
  const c = card(win), need = Math.max(40, 0.16 * c.width);
  if (!beyond.left && area.x - c.x >= need) return 'left';
  if (!beyond.right && c.x + c.width - (area.x + area.width) >= need) return 'right';
  return null;
}
export function tucked(side: Side, win: Rect, area: Rect): Rect {
  const c = card(win);
  const x = side === 'left' ? area.x + STRIP - c.width : area.x + area.width - STRIP;
  return around({ ...c, x, y: within(c.y, c.height, area) }, win);
}
// the place before the tuck: where it was dropped, the card pulled fully onto the screen (NeonTunes' Restore)
export function untucked(win: Rect, area: Rect): Rect {
  const c = card(win);
  const x = Math.max(area.x, Math.min(c.x, area.x + area.width - c.width));
  return around({ ...c, x, y: within(c.y, c.height, area) }, win);
}
// the card wholly on the screens, one or several: across two monitors it is where the user put it
export const onScreens = (win: Rect, areas: Rect[]) => {
  const c = card(win), xs = [c.x, c.x + c.width - 1], ys = [c.y, c.y + c.height - 1];
  return xs.every(x => ys.every(y => areas.some(a => x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height)));
};
// The y the cards' stack stands on: the screen's bottom, or the view's top while its card, as far as it is on this screen,
// crosses the cards' column (the right `column` px) within the stack's height from the bottom
export function cardFloor(area: Rect, column: number, stack: number, box: Rect | null): number {
  const bottom = area.y + area.height;
  if (!box) return bottom;
  const left = Math.max(box.x, area.x, area.x + area.width - column), right = Math.min(box.x + box.width, area.x + area.width);
  const top = Math.max(box.y, area.y), low = Math.min(box.y + box.height, bottom);
  return right <= left || low <= top || low <= bottom - stack ? bottom : top;
}
// Who speaks, as the view shows it: Teams' "… is speaking" goes between a speaker's words, and the card was rebuilt at each
// pause (2026-12-16); the last one stays `ms` after it went, another one shows at once
export function speakerHold(ms: number): (speaker: string, at: number) => string {
  let last = '', seen = -Infinity;
  return (speaker, at) => { if (speaker) { last = speaker; seen = at; return speaker; } return at - seen < ms ? last : ''; };
}
// Teams' page says so, or the user picked a moment ago (`pickedAt`); a state not read (null) is no share
export const shareShown = (page: boolean | null, pickedAt: number, now: number) => page === true || now - pickedAt < HINT_MS;
// the share is over only when the page said it was on and now says it is off: a state not read ends nothing
export const shareEnded = (last: boolean | null, page: boolean | null) => last === true && page === false;
