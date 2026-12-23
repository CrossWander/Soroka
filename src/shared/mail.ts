// The mailboxes as the settings and the panel get them (src/accounts.ts), and a login as the settings give it.
export type MailKind = 'exchange' | 'gmail' | 'imap';
// name: whose a line is, when there are several; page: it has one to open in the browser; bad: the password is refused.
// Never the password
export type MailBox = { id: number; kind: MailKind; name: string; user: string; url: string; host: string; server: string; page: boolean; calendar: boolean; bad: boolean };
export type MailForm = { kind: MailKind; url: string; user: string; password: string; server: string }; // url: Exchange's page; server: another mail's IMAP one
