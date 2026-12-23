// A line of the mail's list (src/notices.ts) as its page gets it: fresh — came since the list was last looked at; opens — a
// click opens something
export type NoticeKind = 'letter' | 'meeting';
export type Notice = { id: string; kind: NoticeKind; title: string; text: string; at: number; fresh: boolean; opens: boolean };
