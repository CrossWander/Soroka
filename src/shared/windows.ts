// What the small windows show (types only), shared by main and their pages: the guide, reactions, the screen picker, the
// sign-in card, the strip over Teams, the call card, the call's compact window and the message card.
import type { Badge, Msg } from './drafts';
import type { QuickHead } from './quick';
import type { OwnStatus } from './status';

export type GuideState = { ai: { ready: boolean; name: string }; aiOff: boolean; jiraUrl: string; quietFrom: string; quietTo: string;
  remindAfter: string; digestAt: string };
export type ReactInfo = { title: string; recent: string[] }; // the card's chat, and the user's recent reactions (ids)
export type ShareSource = { id: string; name: string; screen: boolean; thumb: string; icon: string }; // thumb, icon (its program's; '' none): data: URLs
export type SignInState = '' | 'ask' | 'wait' | 'done'; // '': no card
// the network's state where the strip and Teams' header show it (titleBar.ts netView): no connection, or connecting again
export type NetView = { text: string; tip: string; back: boolean } | null;
export type StripState = { badge: Badge; mail: { unread: number; open: boolean } | null; busy: string; note: string; net: NetView; active: boolean; panel: boolean; settings: boolean; covered: boolean;
  quick: boolean; call: number; share: { since: number; paused: boolean } | null; head: QuickHead | null }; // quick: the quick view is up (its chip); call: the user's join of a call in its own window
  // (its pill), else 0; mail: ✉'s unread letters, its list open, null with no mail connected; panel: the replies or the summary open; head: Teams' header the quick view draws
// Teams' ringing toast as the call card shows it: the caller (or meeting) and Teams' own buttons, by their index there.
// at: Soroka's card of a meeting about to start, its time (HH:MM); now: of a meeting in the mail's calendar, at its start
export type RingView = { kind: 'call' | 'meeting'; title: string; message: string; live: boolean; buttons: { label: string; reject: boolean }[]; at?: string; now?: boolean };
// the call as the compact window shows it, each second; mic/video/hand null: not known
export type MiniView = { mic: boolean | null; video: boolean | null; hand: boolean | null; count: number; speaker: string; people: string[];
  title: string; since: number; folded: boolean; tucked: '' | 'left' | 'right'; others: boolean; share: SharingView | null }; // tucked: at that screen edge, its tab on screen (src/compact.ts); others: others' video off (calls.ts othersVideo)
export type MiniAct = 'mic' | 'video' | 'hand' | 'roster' | 'leave' | 'fold' | 'unfold' | 'expand' | 'back' | 'others' | 'sharePause' | 'shareStop' | 'shareShow'; // back: from the edge; others: others' video off or back
// The user's own share of a screen or a window as its controls show it (src/ownShare.ts, web/sharing), each second. look: the setting's; gone:
// the shared window is minimized; mic null: not known; name: the screen's or the window's; pic: what the viewers get, a data: URL
export type SharingView = { look: 'tab' | 'card' | 'panel'; since: number; paused: boolean; canPause: boolean; gone: boolean; mic: boolean | null; name: string; pic: string };
export type SharingAct = 'pause' | 'stop' | 'show' | 'mic'; // pause: and back; show: the minimized window
// The controls' window: its size with the controls open, the part of it on screen now, whether the picture is in sight
export type SharingBox = { look: SharingView['look']; width: number; height: number; hit: { x: number; y: number; width: number; height: number }; open: boolean };
// The tray icon's panel (src/tray.ts). alerts: what cannot wait, on top; count: the replies waiting; quiet: till when the
// hour of quiet started here runs, '' none; ready: Teams is in and answers; status null: not known; recent: open false: nothing to open
export type TrayView = { head: string; mode: string; alerts: { act: TrayAct; label: string }[]; count: number; quiet: string; ready: boolean;
  status: OwnStatus | null; recent: { at: number; time: string; title: string; open: boolean }[] };
export type TrayAct = 'open' | 'signIn' | 'others' | 'drafts' | 'quiet' | 'quietOff' | 'summary' | 'nest' | 'settings' | 'guide' | 'reload' | 'quit' | 'close';
// The message card as main sends it (src/toast.ts toast()). reply: a message card (its draft n): the AI's variants made
// already, the quick replies, the chat's messages, whether «In brief» and the agent are offered, what the messages carry
// (marks); stack: a channel's mentions (key: 'chan:' + the channel); actions: its buttons' labels; life: ms on screen, 0 a
// question that waits for the user; full: the whole message, lines kept; sample: the guide's example card; reply.noAnswer:
// "AI marks…" found it waits for nothing (the grey mark, 4 s); sends: its first action sends a message, the card stays till
// that has gone; until: it counts down to a send of its own, {left} in its title («0:48»): when that is (toast:until brings a new one), null: the count stands
export type ToastView = { title: string; message: string; hint?: string; tone?: 'accent' | 'error'; full?: boolean; sample?: boolean;
  reply?: { n: string; variants: string[]; ai: boolean; quick: string[]; msgs: Msg[]; brief: boolean; agent: boolean; marks: string[]; noAnswer?: boolean };
  stack?: { key: string; msgs: Msg[] }; sends?: boolean; until?: number | null; actions: string[]; icon: string; life: number; closeLabel: string };
