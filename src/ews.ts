// The mail's calendar over EWS (Exchange Web Services, on-premises Exchange): the SOAP requests and the reading of their
// answers. Apart from Electron, tested alone (test/ews.test.ts); the signed request itself is mail.ts'.
// ponytail: answers read by regex over the shape Exchange sends (t:/m: prefixes, the fields asked for); an XML parser if
// another server's answers ever differ

// A meeting as read: start, end epoch ms; response: EWS' MyResponseType (Accept, Decline, Organizer…); link: the join link
// in its body, undefined till the body is read, '' when it has none
export type MailMeeting = { id: string; changeKey: string; subject: string; start: number; end: number; place: string; cancelled: boolean;
  response: string; allDay: boolean; link?: string };

// EWS' address on the mail's server: the address the user opens the mail at, its origin
export function ewsUrl(owa: string) {
  const u = new URL(owa);
  if (u.protocol !== 'https:') throw new Error('the mail\'s address is not https');
  return `${u.origin}/EWS/Exchange.asmx`;
}

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const soap = (body: string) => '<?xml version="1.0" encoding="utf-8"?>'
  + '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"'
  + ' xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">'
  + `<soap:Header><t:RequestServerVersion Version="Exchange2013"/></soap:Header><soap:Body>${body}</soap:Body></soap:Envelope>`;
const FIELDS = ['item:Subject', 'calendar:Start', 'calendar:End', 'calendar:Location', 'calendar:IsCancelled', 'calendar:MyResponseType', 'calendar:IsAllDayEvent'];

// The meetings between the two times, recurring ones as their occurrences (a calendar view); 1000 at most: a busy month
// past fewer would lose its last days without a word
export const calendarRequest = (from: Date, to: Date) => soap('<m:FindItem Traversal="Shallow"><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape>'
  + `<t:AdditionalProperties>${FIELDS.map(f => `<t:FieldURI FieldURI="${f}"/>`).join('')}</t:AdditionalProperties></m:ItemShape>`
  + `<m:CalendarView StartDate="${from.toISOString()}" EndDate="${to.toISOString()}" MaxEntriesReturned="1000"/>`
  + '<m:ParentFolderIds><t:DistinguishedFolderId Id="calendar"/></m:ParentFolderIds></m:FindItem>');

// The bodies of these meetings, as HTML: their join links are in them
export const bodiesRequest = (items: { id: string; changeKey: string }[]) => soap('<m:GetItem><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape>'
  + '<t:BodyType>HTML</t:BodyType><t:AdditionalProperties><t:FieldURI FieldURI="item:Body"/></t:AdditionalProperties></m:ItemShape><m:ItemIds>'
  + items.map(i => `<t:ItemId Id="${xmlText(i.id)}" ChangeKey="${xmlText(i.changeKey)}"/>`).join('') + '</m:ItemIds></m:GetItem>');

// XML's entities, once: a value as the server meant it
const decode = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, hex: string, dec: string, name: string) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec)
    : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: '\'' } as Record<string, string>)[name.toLowerCase()]);
const field = (x: string, name: string) => decode(new RegExp(`<t:${name}(?: [^>]*)?>([\\s\\S]*?)</t:${name}>`).exec(x)?.[1] ?? '');
const items = (xml: string, kinds = 'CalendarItem') => [...xml.matchAll(new RegExp(`<t:(${kinds})>([\\s\\S]*?)</t:\\1>`, 'g'))].map(m => {
  const id = /<t:ItemId Id="([^"]*)" ChangeKey="([^"]*)"/.exec(m[2]);
  return { x: m[2], id: decode(id?.[1] ?? ''), changeKey: decode(id?.[2] ?? '') };
});
// an answer whose every message succeeded; a fault, an error or anything else is none. By the messages' own tags: a subject
// or a letter's first words may quote such an answer
const ok = (xml: string) => /<m:\w*ResponseMessage ResponseClass="Success"/.test(xml) && !/<m:\w*ResponseMessage ResponseClass="(?:Error|Warning)"/.test(xml);

export function parseMeetings(xml: string): MailMeeting[] | null {
  if (!ok(xml)) return null;
  return items(xml).filter(i => i.id).map(({ x, id, changeKey }) => ({ id, changeKey, subject: field(x, 'Subject').trim(),
    start: Date.parse(field(x, 'Start')), end: Date.parse(field(x, 'End')), place: field(x, 'Location'),
    cancelled: field(x, 'IsCancelled') === 'true', response: field(x, 'MyResponseType'), allDay: field(x, 'IsAllDayEvent') === 'true' }));
}

// The join link in a body or a place: Teams' first (its long form or the short one), else Zoom's or Google Meet's; its &amp; as
// the link's &. The host whole: a look-alike would open from the card's Join
const LINKS = [/https:\/\/teams\.microsoft\.com\/(?:l\/meetup-join|meet)\/[^\s"'<>]+/, /https:\/\/(?:[\w-]+\.)*zoom\.us\/j\/[^\s"'<>]+/, /https:\/\/meet\.google\.com\/[\w-]+/];
export const linkIn = (html: string) => { for (const re of LINKS) { const m = re.exec(html); if (m) return m[0].replace(/&amp;/g, '&'); } return ''; };
export const parseBodies = (xml: string) => new Map(items(xml).filter(i => i.id).map(({ x, id }) => [id, linkIn(field(x, 'Body'))] as [string, string]));

// A Teams join link as the msteams: link Soroka opens (linkHandler.takeLink, teamsLinks.teamsLink); null for another one
const TEAMS_JOIN = /^https:\/\/teams\.microsoft\.com(\/(?:l\/meetup-join|meet)\/.+)$/;
export const teamsArg = (link: string) => { const m = TEAMS_JOIN.exec(link); return m ? `msteams://teams.microsoft.com${m[1]}` : null; };
// The meeting chat's id a Teams join link carries ('' none): the meeting card of Teams' own chats has it too (calls.ts)
export function meetingChat(link: string) {
  const seg = TEAMS_JOIN.exec(link)?.[1].split('/')[3] ?? '';
  try { return /^19:meeting_[^@]+@thread\.v2$/.test(decodeURIComponent(seg)) ? decodeURIComponent(seg) : ''; } catch { return ''; }
}

// ---------- the Inbox's letters (letters.ts) ----------
// toMe: the user is named in «To» themselves — not in «Cc», nor by a group's address (Exchange's own mark, PidTagMessageToMe)
export type Letter = { id: string; from: string; subject: string; text: string; at: number; link: string; toMe: boolean; unread: boolean };
const LETTER_FIELDS = ['item:Subject', 'item:Preview', 'item:DateTimeReceived', 'item:WebClientReadFormQueryString', 'message:From', 'message:IsRead'];
const than = (how: string, name: string, value: string) => `<t:${how}><t:FieldURI FieldURI="${name}"/><t:FieldURIOrConstant><t:Constant Value="${value}"/></t:FieldURIOrConstant></t:${how}>`;
const TO_ME = '<t:ExtendedFieldURI PropertyTag="0x0057" PropertyType="Boolean"/>';
// The letters to the user received after that time, read and not, the newest first. Asked of the server by the mark: 100 newer
// letters of mailing lists hid the user's own under them
export const lettersRequest = (after: Date) => soap('<m:FindItem Traversal="Shallow"><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape>'
  + `<t:AdditionalProperties>${LETTER_FIELDS.map(f => `<t:FieldURI FieldURI="${f}"/>`).join('')}${TO_ME}`
  + '</t:AdditionalProperties></m:ItemShape><m:IndexedPageItemView MaxEntriesReturned="100" Offset="0" BasePoint="Beginning"/>'
  + `<m:Restriction><t:And>${than('IsGreaterThan', 'item:DateTimeReceived', after.toISOString())}`
  + `<t:IsEqualTo>${TO_ME}<t:FieldURIOrConstant><t:Constant Value="true"/></t:FieldURIOrConstant></t:IsEqualTo></t:And></m:Restriction>`
  + '<m:SortOrder><t:FieldOrder Order="Descending"><t:FieldURI FieldURI="item:DateTimeReceived"/></t:FieldOrder></m:SortOrder>'
  + '<m:ParentFolderIds><t:DistinguishedFolderId Id="inbox"/></m:ParentFolderIds></m:FindItem>');

// The Inbox's two counts, unread and all: a small answer that says whether its letters changed ('' not given)
export const inboxRequest = soap('<m:GetFolder><m:FolderShape><t:BaseShape>IdOnly</t:BaseShape><t:AdditionalProperties><t:FieldURI FieldURI="folder:UnreadCount"/>'
  + '<t:FieldURI FieldURI="folder:TotalCount"/></t:AdditionalProperties></m:FolderShape><m:FolderIds><t:DistinguishedFolderId Id="inbox"/></m:FolderIds></m:GetFolder>');
export function parseInbox(xml: string) {
  const unread = field(xml, 'UnreadCount'), all = field(xml, 'TotalCount');
  return ok(xml) && unread && all ? `${unread}/${all}` : '';
}

// Letters and meeting invitations; not a cancelled meeting's notice, nor others' answers to an invitation
export function parseLetters(xml: string): Letter[] | null {
  if (!ok(xml)) return null;
  const line = (x: string, name: string) => field(x, name).replace(/\s+/g, ' ').trim();
  return items(xml, 'Message|MeetingRequest').filter(i => i.id).map(({ x, id }) => ({ id, from: line(/<t:From>([\s\S]*?)<\/t:From>/.exec(x)?.[1] ?? '', 'Name'),
    subject: line(x, 'Subject'), text: line(x, 'Preview'), at: Date.parse(field(x, 'DateTimeReceived')),
    link: field(x, 'WebClientReadFormQueryString'), toMe: /PropertyTag="0x0*57"[^>]*>\s*<t:Value>true</i.test(x), unread: field(x, 'IsRead') === 'false' })).filter(l => l.at);
}
