// A weak connection in a call (calls.ts popOutCall), inside the call window's Teams page (teamsCalls.ts, or a harness over
// DevTools): Teams' own mark of it, and Teams' own switch for others' video. Each function is serialized as a whole: it
// uses nothing from outside itself. Ids, data-tids and React prop names only, no Teams language. Seen in Teams' code
// 2026-12-04 (Teams 26304): the user's network-strength indicator is [data-testid="local-nsi"] with props
// { isRemoteNsi, networkStrength: Good 0 | Poor 1 | Bad 2 }, a worse level held back 10 s; a company without the indicator
// gets the receive-side alert "ufd_NetworkRecvCatastrophic…" instead. The switch: View → «Другие видео», which flips.

// Poor or Bad on the user's own indicator (Poor too since 2026-12-16: a call lagged, Teams never said Bad), or the receive-side alert
export const netBad = (): boolean => {
  const props = (e: Element, has: string): Record<string, unknown> | null => {
    const key = Object.keys(e).find(k => k.startsWith('__reactFiber$'));
    let f = key ? (e as unknown as Record<string, any>)[key] : null;
    for (let i = 0; f && i < 20; i++, f = f.return) { const p = f.memoizedProps; if (p && typeof p === 'object' && has in p) return p; }
    return null;
  };
  return [...document.querySelectorAll('[data-testid="local-nsi"]')].some(e => { const p = props(e, 'networkStrength'); return !!p && !p.isRemoteNsi && (p.networkStrength === 1 || p.networkStrength === 2); })
    || !!document.querySelector('[data-tid^="ufd_NetworkRecvCatastrophic"]');
};

// Others' video to `want`, through View (under More when the bar is narrow). It flips, so the state is read first.
// 'busy': a menu or popup is open, the user's maybe: the next look tries again. The menus it opened close; the focus goes back.
// Teams' unified call bar (2026-12, its code read 2026-12-17) keeps a control's id in its React props only: More and the
// switch had no id in the page in that day's meeting, and every press said 'missing'. Not found says at which step and
// what the bar and its open menus hold (ids only, an address masked), for the log.
export const incomingVideo = async (want: 'off' | 'on'): Promise<'off' | 'on' | 'already' | 'busy' | `missing ${string}`> => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  const shown = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find(e => e.getClientRects().length);
  const props = (e: Element, has: string): Record<string, unknown> | null => {
    const key = Object.keys(e).find(k => k.startsWith('__reactFiber$'));
    let f = key ? (e as unknown as Record<string, any>)[key] : null;
    for (let i = 0; f && i < 20; i++, f = f.return) { const p = f.memoizedProps; if (p && typeof p === 'object' && has in p) return p; }
    return null;
  };
  // the bar's control an element is part of: the nearest props with an id and Teams' itemType or rendererType — the nearest,
  // since a menu's items are portals whose fibers go on up to the button that opened the menu
  const control = (e: Element): Record<string, unknown> | null => {
    const key = Object.keys(e).find(k => k.startsWith('__reactFiber$'));
    let f = key ? (e as unknown as Record<string, any>)[key] : null;
    for (let i = 0; f && i < 25; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && typeof p === 'object' && typeof p.id === 'string' && ('itemType' in p || 'rendererType' in p)) return p;
    }
    return null;
  };
  const ITEMS = 'button, [role^="menuitem"]', OPTIONS = 'ViewModeMoreOptionsMenuControl-id';
  const find = (id: string) => shown(`#${id}`) ?? [...document.querySelectorAll<HTMLElement>(ITEMS)].find(e => e.getClientRects().length && control(e)?.id === id);
  const wait = async (...ids: string[]) => { for (let i = 0; i < 15; i++) { for (const id of ids) { const e = find(id); if (e) return e; } await sleep(100); } return undefined; };
  const held = () => [...new Set([...document.querySelectorAll<HTMLElement>(ITEMS)]
    .filter(e => e.getClientRects().length && e.closest('[data-tid="ubar-toolbar-wrapper"], .fui-MenuPopover'))
    .map(e => (e.getAttribute('data-tid') || e.id || String(control(e)?.id ?? '?')).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '(person)')))].slice(0, 25).join(' ');
  // an open menu or popup by its button or surface: Teams' video stage itself is a shown [role="menu"] (only-videos-wrapper)
  if (shown('[aria-haspopup][aria-expanded="true"], .fui-MenuPopover')) return 'busy';
  const focus = document.activeElement as HTMLElement | null, opened: HTMLElement[] = [];
  try {
    let item = find('incoming-video-button'), step = 'more';
    if (!item) {
      let view = find('view-mode-button');
      const more = view ? undefined : find('callingButtons-showMoreBtn');
      if (more) { more.click(); opened.push(more); step = 'view'; view = await wait('view-mode-button'); }
      if (view) {
        view.click(); opened.push(view); step = 'switch';
        item = await wait('incoming-video-button', OPTIONS);
        // in View's own «More options» (2026-12-29, a meeting in Teams' own window)
        if (item && item === find(OPTIONS)) { item.click(); opened.push(item); item = await wait('incoming-video-button'); }
      }
    }
    if (!item) return `missing ${step}: ${held()}`;
    // its state: the switch's own props (isIncomingVideoOn), else the nearest uiStatus up from the item — its menu item
    // renderer's (2026-12-17: only there; the page shows none of it, no aria-checked for on/off) — which Teams sets 'off'
    // while others' video is on (the item turns it off); 'open'/'closed' there would be a menu's, not the switch's
    const p = props(item, 'isIncomingVideoOn'), status = props(item, 'uiStatus')?.uiStatus;
    const on = p ? !!p.isIncomingVideoOn : status === 'off' ? true : status === 'on' ? false : undefined;
    if (on === undefined) return `missing state (uiStatus ${String(status)}): ${held()}`;
    if (on === (want === 'on')) return 'already';
    item.click();
    return want;
  } finally {
    for (const b of opened.reverse()) if (b.isConnected && b.getAttribute('aria-expanded') === 'true') b.click();
    if (focus?.isConnected && focus !== document.body) focus.focus();
  }
};

// What the call brings in, for the log (calls.ts popOutCall): whether a shared screen hidden (teamsCalls.hideShare)
// still comes in, before Soroka hides one by itself on a weak network (2026-12-18). Teams' own connections, caught on the methods
// of RTCPeerConnection's prototype, whatever reference to the class Teams keeps: its stats polls (getStats) find one made
// before the install. Kept in window.__tbPcs; a closed one is dropped at the next read.
export const peerWatch = (): void => {
  const w = window as any;
  if (w.__tbPcs) return;
  const pcs = (w.__tbPcs = new Set<RTCPeerConnection>()), proto = w.RTCPeerConnection?.prototype;
  for (const m of ['getStats', 'setLocalDescription', 'setRemoteDescription', 'addIceCandidate']) {
    const own = proto?.[m];
    if (typeof own === 'function') proto[m] = function (this: RTCPeerConnection, ...a: unknown[]) { pcs.add(this); return own.apply(this, a); };
  }
};
// The inbound streams of the known connections, by SSRC: bytes so far, the frame's size and rate (a shared screen is big and
// slow, a camera smaller and quicker); share: a shared screen on Teams' stage (hidden or not). Teams' code 2026-12-23: each
// stream's tile is marked ScreenSharing or Video. The wrapper looked for before, stream-item-screen-share-bounds, is drawn
// only around a share moved off the stage: 14 minutes of one in a daily were never seen (2026-12-22).
export const SHARE_STAGE = '[data-cid="calling-participant-stream"][data-stream-type="ScreenSharing"]';
export const videoIn = async (stage: string) => {
  const w = window as any, pcs: Set<RTCPeerConnection> = w.__tbPcs ?? new Set(), streams: { id: string; kind: string; bytes: number; w: number; h: number; fps: number }[] = [];
  for (const pc of [...pcs]) {
    if (pc.connectionState === 'closed') { pcs.delete(pc); continue; }
    (await pc.getStats()).forEach((s: any) => {
      if (s.type === 'inbound-rtp') streams.push({ id: String(s.ssrc ?? s.id), kind: s.kind, bytes: s.bytesReceived ?? 0, w: s.frameWidth ?? 0, h: s.frameHeight ?? 0, fps: s.framesPerSecond ?? 0 });
    });
  }
  return { pcs: pcs.size, share: !!document.querySelector(stage), streams };
};
