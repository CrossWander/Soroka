// The network as Soroka sees it (network.ts polls it): offline while Windows says so, settling for 30 s after it comes back
// or after a wake, then settled. A catch-up (the page loaded again, or the open chat opened again) after a wake or an
// outage over 2 min, once; Teams catches up shorter blinks by itself. Pure, for test/network.test.ts.
export type Net = { online: boolean; since: number; lostFor: number; woke: boolean };

export const SETTLE = 30_000, LONG = 120_000, SHOW = 10_000;

// started online: settled already; started offline: its first network is like one after a wake, caught up once it settles
export const start = (online: boolean, now: number): Net => ({ online, since: online ? now - SETTLE : now, lostFor: 0, woke: !online });

export const observe = (n: Net, online: boolean, now: number): Net =>
  online === n.online ? n : { ...n, online, since: now, lostFor: online ? Math.max(n.lostFor, now - n.since) : n.lostFor }; // the longest outage not yet caught up

export const wake = (n: Net, now: number): Net => ({ ...n, since: now, woke: true });

export const settled = (n: Net, now: number) => n.online && now - n.since >= SETTLE;

export const catchUp = (n: Net, now: number) => settled(n, now) && (n.woke || n.lostFor > LONG);

export const caughtUp = (n: Net): Net => ({ ...n, woke: false, lostFor: 0 });

// How long the Teams page's local data has been current (summary.ts morning card): since its load, or since a wake or the
// network last changed under it, whichever came later — the night's messages reach it only after that; offline, or never
// loaded, 0. A wake's catch-up loads the page again (pageLoad.ts), and the age starts over from that load.
export const dataAge = (n: Net, loadedAt: number, now: number) => (n.online && loadedAt ? now - Math.max(loadedAt, n.since) : 0);

// What the header, the strip and the tray say (titleBar.ts netView): 'off' after 10 s without network, not for a Wi-Fi blink;
// 'back' while it settles before a catch-up (Soroka waits, then loads Teams again); '' otherwise: back from a shorter outage,
// Teams catches up by itself and Soroka does nothing to wait for (a pill for 30 s of nothing puzzled, 2026-12-08)
export const shown = (n: Net, now: number): 'off' | 'back' | '' =>
  !n.online ? (now - n.since >= SHOW ? 'off' : '') : !settled(n, now) && (n.woke || n.lostFor > LONG) ? 'back' : '';

// Windows' connectivity hint (NLA, what its tray's network icon shows): 1 none, 2 local only (no Teams there either: a
// network that wants a sign-in page first), 3 internet, 4 constrained; unknown (0) and hidden (5) say nothing
export const fromHint = (level: number): boolean | undefined => (level >= 1 && level <= 4 ? level >= 3 : undefined);
