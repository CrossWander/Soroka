// Teams' status with an end time, set through its own avatar menu → "Duration" panel inside the Teams page (teams.ts
// setStatusUntil, or a harness over DevTools), so Teams' server ends it on time with Soroka or the computer off. Serialized as
// a whole: it uses nothing from outside itself. DOM clicks only, which work in the hidden window. Only ids and data-tids
// that carry no Teams language; the panel's options by position. Seen 2026-12-04 (Teams 26304):
// statuses Available, Busy, Do not disturb, Be right back, Appear away, Appear offline; "reset after" 30 min, 1 hour,
// 2 hours, Today, This week, Custom (half-hour slots of a day, past ones disabled).
export type StatusArg = { index: number; endMs: number };
export const statusPage = async ({ index, endMs }: StatusArg): Promise<'set' | 'unconfirmed' | { missing: string }> => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  const find = async <E extends Element = HTMLElement>(sel: string) => {
    for (let i = 0; i < 20; i++) { const e = document.querySelector<E>(sel); if (e) return e; await sleep(100); }
    return null;
  };
  // an option of a Fluent combobox: its list is the one the box names while open. A click the moment the list shows is
  // dropped (seen live): a pause first; picked once the box has closed.
  const pick = async (box: HTMLElement, option: (list: Element) => HTMLElement | null | undefined) => {
    box.click();
    for (let i = 0; i < 20; i++) {
      const list = document.getElementById(box.getAttribute('aria-controls') ?? ''), o = list && option(list);
      if (o) {
        await sleep(300);
        o.click();
        for (let j = 0; j < 10 && box.getAttribute('aria-expanded') === 'true'; j++) await sleep(100);
        return box.getAttribute('aria-expanded') !== 'true';
      }
      await sleep(100);
    }
    return false;
  };
  const avatar = await find('#idna-me-control-avatar-trigger');
  if (!avatar) return { missing: 'avatar' };
  avatar.click();
  const menu = await find('[data-tid="set-presence-status-menu-item"]');
  if (!menu) return { missing: 'status menu' };
  menu.click();
  const duration = await find('[data-tid="set-availability-duration"]');
  if (!duration) return { missing: 'duration' };
  duration.click();
  const status = await find('#set-availability-choose-availability-dropdown');
  // No telling here whether a status was set by hand (seen live): the menu's radios stay unchecked, and the panel keeps the
  // end it was last given after the status has gone. The schedule goes by the avatar's label (presence.ts).
  if (!status || !(await pick(status, list => list.querySelectorAll<HTMLElement>('[role="option"]')[index]))) return { missing: 'status list' };
  const after = await find('#set-availability-clear-availability-after-dropdown');
  if (!after || !(await pick(after, list => list.querySelector<HTMLElement>('[data-tid="me-control-set-availability-menu-item-custom"]')))) return { missing: 'reset list' };
  const slots = await find<HTMLSelectElement>('select[data-tid="custom-expiry-time-picker"]');
  if (!slots) return { missing: 'time slot' };
  // the first half hour at or after the end (ends come rounded to half hours: schedule.ts); one past today's last slot,
  // midnight: "Today", to midnight
  const slot = [...slots.options].find(o => !o.disabled && Number(o.value) >= endMs);
  if (slot) { slots.value = slot.value; slots.dispatchEvent(new Event('change', { bubbles: true })); }
  else if (!(await pick(after, list => list.querySelectorAll<HTMLElement>('[role="option"]')[3]))) return { missing: 'reset list' };
  const done = await find('#me-control-set-availability-update-availability-button');
  if (!done) return { missing: 'done' };
  done.click();
  // set once the panel has gone with its button; one still open did not take it: no step of the menu missing, tried again
  for (let i = 0; i < 20 && done.isConnected; i++) await sleep(100);
  return done.isConnected ? 'unconfirmed' : 'set';
};
