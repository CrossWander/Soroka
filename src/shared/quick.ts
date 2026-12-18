// The quick view of the chats (web/quick) during a call, while the main window's Teams loads: what main hands it, read from
// Teams' saved data (src/quickData.ts). Text only, as Teams stored it.
export type QuickChat = { id: string; title: string; preview: string; time: string; unread: boolean; mention: boolean };
// at: ms; images: how many pictures (they need Teams' sign-in to show); files: their names; reactions: by emoji, with counts
export type QuickMsg = { id: string; at: number; author: string; mine: boolean; text: string; quote?: string; replyTo?: string;
  images: number; files: string[]; reactions: { emoji: string; count: number }[] };
// How the user's Teams looks (quickView.ts keepLook): its rail as a picture ('' none), its width and the chat list's (0: not
// measured), and its styles as CSS variables of web/quick
// head: Teams' header as a picture at the page width it was taken at, its colours (#rrggbb), where Soroka's ▤ ⚙ group sits in
// it and the group's colours — what the title bar draws while the quick view is up (src/titleBar.ts, web/strip)
export type QuickHead = { pic: string; width: number; height: number; bg: string; fg: string; group: { x: number; w: number }; brand: string; brandFg: string };
export type QuickLook = { rail: string; width: number; list: number; vars: Record<string, string>; head?: QuickHead };
// open: the chat shown first; band: the page's band under the title bar, making Soroka's strip Teams' header's height (0 under
// Teams' header itself)
export type QuickState = { chats: QuickChat[]; open: string; look?: QuickLook; band?: number };
