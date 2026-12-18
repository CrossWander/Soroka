// The quick view of the chats (web/quick) during a call, while the main window's Teams loads: what main hands it, read from
// Teams' saved data (src/quickData.ts). Text only, as Teams stored it.
export type QuickChat = { id: string; title: string; preview: string; time: string; unread: boolean; mention: boolean };
// at: ms; images: how many pictures (they need Teams' sign-in to show); files: their names; reactions: by emoji, with counts
export type QuickMsg = { id: string; at: number; author: string; mine: boolean; text: string; quote?: string; replyTo?: string;
  images: number; files: string[]; reactions: { emoji: string; count: number }[] };
// How the user's Teams looks (quickView.ts keepLook): its rail as a picture ('' none), its width and the chat list's (0: not
// measured), and its styles as CSS variables of web/quick
export type QuickLook = { rail: string; width: number; list: number; vars: Record<string, string> };
export type QuickState = { chats: QuickChat[]; open: string; look?: QuickLook }; // open: the chat shown first
