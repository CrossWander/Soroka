// The mailboxes as the settings and the panel get them (src/accounts.ts), and a login as the settings give it.
export type MailKind = 'exchange' | 'gmail' | 'imap';
// name: whose a line is, when there are several; page: it has one to open in the browser; bad: the password is refused; away: since when it
// does not answer, 0 it does or did a moment ago.
// Never the password
export type MailBox = { id: number; kind: MailKind; name: string; user: string; url: string; host: string; server: string; page: boolean; calendar: boolean; bad: boolean; away: number };
export type MailForm = { kind: MailKind; url: string; user: string; password: string; server: string }; // url: Exchange's page, another mail's too ('' none); server: another mail's IMAP one

// The IMAP server and the page of well-known mail, by the address; null for the rest: a company's domain says nothing of its server
const icloud = { server: 'imap.mail.me.com', page: 'https://www.icloud.com/mail' }, yahoo = { server: 'imap.mail.yahoo.com', page: 'https://mail.yahoo.com' };
const KNOWN = new Map([['icloud.com', icloud], ['me.com', icloud], ['mac.com', icloud], ['yahoo.com', yahoo], ['ymail.com', yahoo],
  ['ukr.net', { server: 'imap.ukr.net', page: 'https://mail.ukr.net' }], ['gmail.com', { server: 'imap.gmail.com', page: 'https://mail.google.com' }]]);
export const serverOf = (address: string) => KNOWN.get(/.@([^@]+)$/.exec(address.trim().toLowerCase())?.[1] ?? '') ?? null;
