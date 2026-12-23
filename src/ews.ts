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

// The meetings between the two times, recurring ones as their occurrences (a calendar view)
export const calendarRequest = (from: Date, to: Date) => soap('<m:FindItem Traversal="Shallow"><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape>'
  + `<t:AdditionalProperties>${FIELDS.map(f => `<t:FieldURI FieldURI="${f}"/>`).join('')}</t:AdditionalProperties></m:ItemShape>`
  + `<m:CalendarView StartDate="${from.toISOString()}" EndDate="${to.toISOString()}" MaxEntriesReturned="200"/>`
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
const items = (xml: string) => [...xml.matchAll(/<t:CalendarItem>([\s\S]*?)<\/t:CalendarItem>/g)].map(m => {
  const id = /<t:ItemId Id="([^"]*)" ChangeKey="([^"]*)"/.exec(m[1]);
  return { x: m[1], id: decode(id?.[1] ?? ''), changeKey: decode(id?.[2] ?? '') };
});
// an answer whose every message succeeded; a fault, an error or anything else is none
const ok = (xml: string) => /ResponseClass="Success"/.test(xml) && !/ResponseClass="(?:Error|Warning)"/.test(xml);

export function parseMeetings(xml: string): MailMeeting[] | null {
  if (!ok(xml)) return null;
  return items(xml).filter(i => i.id).map(({ x, id, changeKey }) => ({ id, changeKey, subject: field(x, 'Subject'),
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
