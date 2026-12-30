// The mail's calendar over EWS (Exchange Web Services, on-premises Exchange): the SOAP requests and the reading of their
// answers. Apart from Electron, tested alone (test/ews.test.ts); the signed request itself is exchange.ts'.
// ponytail: answers read by regex over the shape Exchange sends (t:/m: prefixes, the fields asked for); an XML parser if
// another server's answers ever differ

import { decode, linkIn, oneLine, type Letter, type MailMeeting } from './mailbox';

// EWS' address on the mail's server: the address the user opens the mail at, its origin
export function ewsUrl(owa: string) {
  const u = new URL(owa);
  if (u.protocol !== 'https:') throw new Error('the mail\'s address is not https');
  return `${u.origin}/EWS/Exchange.asmx`;
}

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const soap = (body: string, version = 'Exchange2013') => '<?xml version="1.0" encoding="utf-8"?>'
  + '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"'
  + ' xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">'
  + `<soap:Header><t:RequestServerVersion Version="${version}"/></soap:Header><soap:Body>${body}</soap:Body></soap:Envelope>`;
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

// The tags of these names, each with what is inside it, in one pass: a lazy regex up to the closing tag went through the whole answer
// again for every tag left open
function tags(xml: string, names: string, attrs = '') {
  const open = new RegExp(`<(${names})${attrs || '(?: [^<>]*)?'}>`, 'g'), found: { name: string; attr?: string; x: string }[] = [];
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    const end = xml.indexOf(`</${m[1]}>`, open.lastIndex);
    if (end < 0) break;
    found.push({ name: m[1]!, attr: m[2], x: xml.slice(open.lastIndex, end) });
    open.lastIndex = end;
  }
  return found;
}
const raw = (x: string, name: string) => { const at = x.search(new RegExp(`<t:${name}[ >]`)); return at < 0 ? '' : tags(x.slice(at), `t:${name}`)[0]?.x ?? ''; };
const field = (x: string, name: string) => decode(raw(x, name));
const items = (xml: string, kinds = 't:CalendarItem') => tags(xml, kinds).map(({ name, x }) => {
  const id = /<t:ItemId Id="([^"]*)" ChangeKey="([^"]*)"/.exec(x);
  return { kind: name.slice(2), x, id: decode(id?.[1] ?? ''), changeKey: decode(id?.[2] ?? '') };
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

// The join link in each body, by the meeting's id
export const parseBodies = (xml: string) => new Map(items(xml).filter(i => i.id).map(({ x, id }) => [id, linkIn(field(x, 'Body'))] as [string, string]));

// ---------- the Inbox's letters (letters.ts) ----------
const LETTER_FIELDS = ['item:Subject', 'item:Preview', 'item:DateTimeReceived', 'item:WebClientReadFormQueryString', 'message:From', 'message:IsRead'];
const than = (how: string, name: string, value: string) => `<t:${how}><t:FieldURI FieldURI="${name}"/><t:FieldURIOrConstant><t:Constant Value="${value}"/></t:FieldURIOrConstant></t:${how}>`;
// the user named in «To» themselves: Exchange's own mark, PidTagMessageToMe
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

// Letters and meeting invitations; not a cancelled meeting's notice, nor others' answers to an invitation. link: as the server
// gives it, exchange.ts makes the letter's page of it
export function parseLetters(xml: string): Letter[] | null {
  if (!ok(xml)) return null;
  const line = (x: string, name: string) => oneLine(field(x, name));
  return items(xml, 't:Message|t:MeetingRequest').filter(i => i.id).map(({ x, id }) => ({ id, from: line(raw(x, 'From'), 'Name'),
    subject: line(x, 'Subject'), text: line(x, 'Preview'), at: Date.parse(field(x, 'DateTimeReceived')),
    link: field(x, 'WebClientReadFormQueryString'), toMe: /PropertyTag="0x0*57"[^<>]*>\s*<t:Value>true</i.test(x), unread: field(x, 'IsRead') === 'false' })).filter(l => l.at);
}

// Letters marked read, in two questions: the server takes a change only with the item's change key of this moment. No «read» notice
// goes to the senders for it (SuppressReadReceipts: Exchange 2013 SP1 and on; an older server refuses the request, so none goes there either)
type Item = { kind: string; id: string; changeKey: string };
export const itemsRequest = (ids: string[]) => soap('<m:GetItem><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape></m:ItemShape><m:ItemIds>'
  + ids.map(id => `<t:ItemId Id="${xmlText(id)}"/>`).join('') + '</m:ItemIds></m:GetItem>');
export const readRequest = (of: Item[]) => soap('<m:UpdateItem MessageDisposition="SaveOnly" ConflictResolution="AlwaysOverwrite" SuppressReadReceipts="true"><m:ItemChanges>'
  + of.map(i => `<t:ItemChange><t:ItemId Id="${xmlText(i.id)}" ChangeKey="${xmlText(i.changeKey)}"/><t:Updates><t:SetItemField><t:FieldURI FieldURI="message:IsRead"/>`
    + `<t:${i.kind}><t:IsRead>true</t:IsRead></t:${i.kind}></t:SetItemField></t:Updates></t:ItemChange>`).join('') + '</m:ItemChanges></m:UpdateItem>', 'Exchange2013_SP1');
// every letter's own answer is a success, or says that it is no longer there
export function allDone(xml: string) {
  const each = tags(xml, 'm:\\w*ResponseMessage', ' ResponseClass="(\\w+)"[^<>]*');
  return each.length > 0 && each.every(({ attr, x }) => attr === 'Success' || x.includes('>ErrorItemNotFound<'));
}
export const parseItems = (xml: string): Item[] | null => (allDone(xml) ? items(xml, 't:Message|t:MeetingRequest').map(({ kind, id, changeKey }) => ({ kind, id, changeKey })) : null);
