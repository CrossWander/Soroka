// The Teams page's part of the user's own share (ownShare.ts): the stream Teams took, kept for its picture, and the row under the chats
// list with that picture, the time, pause and stop.
import type { SharingAct } from './shared/windows';

// Before Teams' scripts (callMode.ts): the stream it takes to share is kept, for a picture of it with no second capture
export const KEEP_STREAM = () => {
  const media = navigator.mediaDevices, take = media?.getDisplayMedia;
  if (take) media.getDisplayMedia = async (...a) => { const stream = await take.apply(media, a); (window as { __tbShare?: MediaStream }).__tbShare = stream; return stream; };
};

export const SHARE_ACT = 'tbShareAct'; // bound in Teams' page (pageLoad.ts watch)
// note: in the time's place (paused, the window minimized); other: pause and back, or the minimized window back; null: Teams cannot pause
export type Row = { time: string; note: string; paused: boolean; label: string; name: string; stop: string; other: { act: SharingAct; label: string } | null };

// null takes it away. The chats list ends above it: its pane (as quickView.ts finds it: the outermost box of the list that starts at the
// rail's edge) gets a space at the bottom; with no list on screen there is neither
export const drawRow = ([row, binding]: [Row | null, string]) => {
  const w = window as any, at = (e: Element) => e.getBoundingClientRect();
  const rail = Math.round(document.querySelector('[data-tid="app-layout-area--nav"]')?.getBoundingClientRect().right ?? 0);
  let pane = document.querySelector('[role="tree"]');
  while (pane?.parentElement && Math.round(at(pane.parentElement).left) >= rail && at(pane.parentElement).width < innerWidth / 2) pane = pane.parentElement;
  const mark = (p: Element | null) => { for (const e of document.querySelectorAll('[data-tb-own-pane]')) if (e !== p) e.removeAttribute('data-tb-own-pane'); p?.setAttribute('data-tb-own-pane', ''); };
  let el = document.getElementById('tb-own');
  if (!row) { el?.remove(); document.getElementById('tb-own-css')?.remove(); mark(null); return; }
  if (!document.getElementById('tb-own-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'tb-own-css', textContent: `
    [data-tb-own-pane] { box-sizing: border-box !important; padding-bottom: 66px !important; }
    #tb-own { position: fixed; z-index: 900; box-sizing: border-box; height: 54px; display: flex; align-items: center; gap: 8px; padding: 0 8px; border-radius: 8px; user-select: none;
      background: var(--colorNeutralBackground1, #fff); color: var(--colorNeutralForeground1, #242424); box-shadow: 0 0 0 1px var(--colorNeutralStroke1, #d1d1d1); font: 12.5px/1.25 "Segoe UI", system-ui, sans-serif; }
    #tb-own .pic { position: relative; flex: none; width: 60px; height: 34px; }
    #tb-own video { position: absolute; left: 0; bottom: 0; width: 60px; height: 34px; border-radius: 3px; object-fit: contain; background: #000; box-shadow: 0 0 0 2px #f22;
      transition: width .24s cubic-bezier(.25,1,.35,1), height .24s cubic-bezier(.25,1,.35,1); }
    #tb-own.still video { box-shadow: 0 0 0 2px #ffb900; }
    #tb-own .pic:hover video { width: 320px; height: 180px; border-radius: 8px; }
    #tb-own .what { flex: 1; min-width: 0; }
    #tb-own .what > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tb-own b { font-weight: 600; }
    #tb-own .time { font-variant-numeric: tabular-nums; color: var(--colorNeutralForeground2, #616161); }
    #tb-own button { all: unset; flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 6px; cursor: pointer; background: var(--colorNeutralBackground4, #ececec); }
    #tb-own button:hover { background: var(--colorNeutralBackground1Hover, #e0e0e0); }
    #tb-own button:focus-visible { outline: 2px solid currentColor; }
    #tb-own button[data-act="stop"] { background: #c4314b; color: #fff; }
    #tb-own button[data-go] { background: #5b5fc7; color: #fff; }
    #tb-own svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    @media (prefers-reduced-motion: reduce) { #tb-own video { transition: none; } }` }));
  const make = (tag: string, cls = '') => Object.assign(document.createElement(tag), { className: cls }), ns = 'http://www.w3.org/2000/svg';
  if (!el) {
    el = make('div'); el.id = 'tb-own';
    const pic = make('div', 'pic'), what = make('div', 'what');
    pic.append(Object.assign(document.createElement('video'), { muted: true, disablePictureInPicture: true }));
    what.append(make('b'), make('span', 'time'));
    el.append(pic, what);
    document.body.append(el);
  }
  const video = el.querySelector('video')!, stream = (w.__tbShare as MediaStream | undefined) ?? null;
  if (video.srcObject !== stream) video.srcObject = stream;
  if (row.paused) video.pause(); else if (stream && video.paused) void video.play().catch(() => {}); // paused: it stands at what the viewers were left with
  el.className = row.note ? 'still' : '';
  (el.querySelector('.pic') as HTMLElement).title = row.name;
  el.querySelector('b')!.textContent = row.label;
  el.querySelector('.time')!.textContent = row.note || row.time;
  const buttons = [...(row.other ? [row.other] : []), { act: 'stop' as SharingAct, label: row.stop }], key = JSON.stringify([buttons, row.paused]);
  if (el.dataset.key !== key) { // made anew only as they change; the keyboard stays on the one it was on
    el.dataset.key = key;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#tb-own button')?.dataset.act;
    for (const b of el.querySelectorAll('button')) b.remove();
    for (const { act, label } of buttons) {
      const b = document.createElement('button'), svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
      b.type = 'button'; b.dataset.act = act; b.title = label; b.setAttribute('aria-label', label);
      if (act === 'show' || (act === 'pause' && row.paused)) b.dataset.go = '';
      svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', act === 'stop' ? 'M5 5h6v6H5z' : act === 'show' ? 'M3 13h10M8 10V3M5 6l3-3 3 3' : row.paused ? 'M5 3l8 5-8 5z' : 'M5.5 3.5v9M10.5 3.5v9');
      if (act === 'stop') path.setAttribute('fill', 'currentColor');
      svg.append(path); b.append(svg);
      b.addEventListener('mousedown', e => e.preventDefault()); // the caret stays where the user types
      b.addEventListener('click', () => w[binding]?.(act));
      el.append(b);
      if (act === focused) b.focus();
    }
  }
  const r = pane?.getBoundingClientRect(), seen = !!r && r.width > 120 && r.height > 200;
  mark(seen ? pane : null);
  if (seen) { // Teams' theme is on an element of its own, not on body where the row is; taken each time: the user may change it
    const theme = getComputedStyle(pane!);
    for (const v of ['Background1', 'Background1Hover', 'Background4', 'Foreground1', 'Foreground2', 'Stroke1'].map(c => `--colorNeutral${c}`)) el.style.setProperty(v, theme.getPropertyValue(v));
  }
  el.style.display = seen ? '' : 'none';
  if (seen) { el.style.left = `${r.left + 6}px`; el.style.width = `${r.width - 12}px`; el.style.top = `${r.bottom - 60}px`; }
};
