// A line of the mail's list (src/notices.ts) as its page gets it: words — a letter's first ones, not there after a restart till the
// mailbox is read; unread — in the mailbox itself; opens — a click opens something; box — whose it is, when there are several mailboxes
export type NoticeKind = 'letter' | 'meeting';
export type Notice = { id: string; kind: NoticeKind; title: string; text: string; words?: string; at: number; unread: boolean; opens: boolean; box?: string };
