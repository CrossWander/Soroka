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
export const incomingVideo = async (want: 'off' | 'on'): Promise<'off' | 'on' | 'already' | 'missing' | 'busy'> => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  const shown = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find(e => e.getClientRects().length);
  const wait = async (sel: string) => { for (let i = 0; i < 15; i++) { const e = shown(sel); if (e) return e; await sleep(100); } return undefined; };
  const props = (e: Element, has: string): Record<string, unknown> | null => {
    const key = Object.keys(e).find(k => k.startsWith('__reactFiber$'));
    let f = key ? (e as unknown as Record<string, any>)[key] : null;
    for (let i = 0; f && i < 20; i++, f = f.return) { const p = f.memoizedProps; if (p && typeof p === 'object' && has in p) return p; }
    return null;
  };
  // an open menu or popup by its button or surface: Teams' video stage itself is a shown [role="menu"] (only-videos-wrapper)
  if (shown('[aria-haspopup][aria-expanded="true"], .fui-MenuPopover')) return 'busy';
  const focus = document.activeElement as HTMLElement | null, opened: HTMLElement[] = [];
  try {
    let item = shown('#incoming-video-button');
    if (!item) {
      let view = shown('#view-mode-button');
      const more = view ? undefined : shown('#callingButtons-showMoreBtn');
      if (more) { more.click(); opened.push(more); view = await wait('#view-mode-button'); }
      if (view) { view.click(); opened.push(view); item = await wait('#incoming-video-button'); }
    }
    const p = item && props(item, 'isIncomingVideoOn');
    if (!item || !p) return 'missing';
    if (!!p.isIncomingVideoOn === (want === 'on')) return 'already';
    item.click();
    return want;
  } finally {
    for (const b of opened.reverse()) if (b.isConnected && b.getAttribute('aria-expanded') === 'true') b.click();
    if (focus?.isConnected && focus !== document.body) focus.focus();
  }
};
