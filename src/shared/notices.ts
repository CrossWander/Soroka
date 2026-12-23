// A line of the bell's list (src/notices.ts) as its page gets it: fresh — came since the list was last looked at; opens — a
// click opens something
export type NoticeKind = 'letter' | 'message' | 'meeting' | 'call';
export type Notice = { id: string; kind: NoticeKind; title: string; text: string; at: number; fresh: boolean; opens: boolean };
