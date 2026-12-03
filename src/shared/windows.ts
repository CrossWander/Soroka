// What the small windows show (types only), shared by main and their pages: the guide, reactions, the screen picker, the
// sign-in card, the strip over Teams, the call card and the call's compact window.
import type { Badge } from './drafts';

export type GuideState = { ai: { ready: boolean; name: string }; aiOff: boolean; jiraUrl: string; quietFrom: string; quietTo: string;
  remindAfter: string; digestAt: string };
export type ReactInfo = { title: string; recent: string[] }; // the card's chat, and the user's recent reactions (ids)
export type ShareSource = { id: string; name: string; screen: boolean; thumb: string }; // thumb: a data: URL
export type SignInState = '' | 'ask' | 'wait' | 'done'; // '': no card
export type StripState = { badge: Badge; busy: string; note: string; active: boolean; panel: boolean; settings: boolean; covered: boolean };
// Teams' ringing toast as the call card shows it: the caller (or meeting) and Teams' own buttons, by their index there
export type RingView = { kind: 'call' | 'meeting'; title: string; message: string; live: boolean; buttons: { label: string; reject: boolean }[] };
// the call as the compact window shows it, each second; mic/video/hand null: not known
export type MiniView = { mic: boolean | null; video: boolean | null; hand: boolean | null; count: number; speaker: string; people: string[];
  title: string; since: number; folded: boolean };
export type MiniAct = 'mic' | 'video' | 'hand' | 'roster' | 'leave' | 'fold' | 'unfold' | 'expand';
