// The mail's calendar over EWS (src/ews.ts): the requests and the reading of their answers, on made-up answers only.
import { expect, test } from 'vitest';
import { ewsUrl, calendarRequest, bodiesRequest, parseMeetings, parseBodies, inboxRequest, lettersRequest, parseInbox, parseLetters, itemsRequest, parseItems, readRequest, allDone } from '../src/ews';
import { teamsArg, meetingChat } from '../src/mailbox';
import { teamsLink } from '../src/teamsLinks';

const envelope = (body: string) => '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">'
  + `<s:Header><h:ServerVersionInfo MajorVersion="15" MinorVersion="1"/></s:Header><s:Body>${body}</s:Body></s:Envelope>`;
const found = (items: string, cls = 'Success') => envelope('<m:FindItemResponse><m:ResponseMessages>'
  + `<m:FindItemResponseMessage ResponseClass="${cls}"><m:ResponseCode>NoError</m:ResponseCode><m:RootFolder TotalItemsInView="2" IncludesLastItemInRange="true">`
  + `<t:Items>${items}</t:Items></m:RootFolder></m:FindItemResponseMessage></m:ResponseMessages></m:FindItemResponse>`);
const item = (id: string, fields: string) => `<t:CalendarItem><t:ItemId Id="${id}" ChangeKey="CK${id}"/>${fields}</t:CalendarItem>`;
const TEAMS = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%22Tid%22%3a%22t%22%7d&x=1';
const ZOOM = 'https://us02web.zoom.us/j/123?pwd=x';
// an HTML body as EWS sends it: the HTML escaped once more for the XML, so the link's & is &amp;amp;
const bodies = (list: [string, string][]) => envelope('<m:GetItemResponse><m:ResponseMessages>' + list.map(([id, html]) =>
  `<m:GetItemResponseMessage ResponseClass="Success"><m:ResponseCode>NoError</m:ResponseCode><m:Items>${item(id,
    `<t:Body BodyType="HTML">${html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</t:Body>`)}</m:Items></m:GetItemResponseMessage>`).join('')
  + '</m:ResponseMessages></m:GetItemResponse>');

test('ewsUrl: the mail\'s origin and EWS\'s path; https only', () => {
  expect(ewsUrl('https://mail.example.test/owa/')).toBe('https://mail.example.test/EWS/Exchange.asmx');
  expect(() => ewsUrl('http://x/owa')).toThrow();
});

test('calendarRequest: the calendar folder\'s view between the two times, with the fields read', () => {
  const x = calendarRequest(new Date('2026-12-22T22:00:00Z'), new Date('2026-12-24T22:00:00Z'));
  expect(x).toContain('MaxEntriesReturned="1000"'); // a busy month past 200 lost its last days
  expect(x).toContain('<m:CalendarView StartDate="2026-12-22T22:00:00.000Z" EndDate="2026-12-24T22:00:00.000Z"');
  expect(x).toContain('DistinguishedFolderId Id="calendar"');
  for (const f of ['item:Subject', 'calendar:Start', 'calendar:End', 'calendar:Location', 'calendar:IsCancelled', 'calendar:MyResponseType', 'calendar:IsAllDayEvent'])
    expect(x).toContain(`FieldURI="${f}"`);
});

test('bodiesRequest: the items asked by id and change key, their HTML body', () => {
  const x = bodiesRequest([{ id: 'A1', changeKey: 'K1' }, { id: 'B&2', changeKey: 'K2' }]);
  expect(x).toContain('<t:ItemId Id="A1" ChangeKey="K1"/>');
  expect(x).toContain('<t:ItemId Id="B&amp;2" ChangeKey="K2"/>');
  expect(x).toContain('<t:BodyType>HTML</t:BodyType>');
  expect(x).toContain('FieldURI="item:Body"');
});

test('parseMeetings: each meeting\'s fields, decoded once; no link before its body is read', () => {
  const xml = found(item('A1', '<t:Subject>Звіт &amp;amp; план &lt;Q1&gt;</t:Subject><t:Start>2026-12-23T08:00:00Z</t:Start><t:End>2026-12-23T08:30:00Z</t:End>'
    + '<t:IsAllDayEvent>false</t:IsAllDayEvent><t:Location>Кімната 5</t:Location><t:IsCancelled>false</t:IsCancelled><t:MyResponseType>Accept</t:MyResponseType>')
    + item('B2', '<t:Subject>Свято</t:Subject><t:Start>2026-12-24T00:00:00Z</t:Start><t:End>2026-12-25T00:00:00Z</t:End>'
    + '<t:IsAllDayEvent>true</t:IsAllDayEvent><t:IsCancelled>true</t:IsCancelled><t:MyResponseType>Organizer</t:MyResponseType>'));
  expect(parseMeetings(xml)).toEqual([
    { id: 'A1', changeKey: 'CKA1', subject: 'Звіт &amp; план <Q1>', start: Date.parse('2026-12-23T08:00:00Z'), end: Date.parse('2026-12-23T08:30:00Z'),
      place: 'Кімната 5', cancelled: false, response: 'Accept', allDay: false },
    { id: 'B2', changeKey: 'CKB2', subject: 'Свято', start: Date.parse('2026-12-24T00:00:00Z'), end: Date.parse('2026-12-25T00:00:00Z'),
      place: '', cancelled: true, response: 'Organizer', allDay: true },
  ]);
  expect(parseMeetings(found(item('C4', '<t:Subject> </t:Subject><t:Start>2026-12-23T08:00:00Z</t:Start><t:End>2026-12-23T08:30:00Z</t:End>')))?.[0].subject).toBe(''); // a card and the list then say «meeting»
  expect(parseMeetings(found(item('C3', '<t:Subject>Звіт &amp; план &lt;Q1&gt;</t:Subject><t:Start>2026-12-23T08:00:00Z</t:Start><t:End>2026-12-23T08:30:00Z</t:End>')))?.[0].subject)
    .toBe('Звіт & план <Q1>');
});

test('parseMeetings: an error, a fault or nothing is no answer', () => {
  expect(parseMeetings(found('', 'Error'))).toBeNull();
  expect(parseMeetings(envelope('<s:Fault><faultcode>a:ErrorSchemaValidation</faultcode></s:Fault>'))).toBeNull();
  expect(parseMeetings('')).toBeNull();
  expect(parseMeetings(found(''))).toEqual([]);
});

test('parseBodies: the join link in each body, its & as written; a Teams link first, else Zoom or Meet; none: \'\'', () => {
  const html = (link: string) => `<html><body><p>Приєднатися</p><a href="${link.replace(/&/g, '&amp;')}">Join</a></body></html>`;
  const got = parseBodies(bodies([['A1', html(TEAMS)], ['B2', `<p>${ZOOM}</p>`], ['C3', '<p>Кімната 5</p>'], ['D4', html(ZOOM) + html(TEAMS)]]));
  expect([...got]).toEqual([['A1', TEAMS], ['B2', ZOOM], ['C3', ''], ['D4', TEAMS]]);
});

test('teamsArg: a Teams join link as the msteams: link Soroka opens; another link none', () => {
  expect(teamsArg(TEAMS)).toBe('msteams://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%22Tid%22%3a%22t%22%7d&x=1');
  expect(teamsLink(teamsArg(TEAMS)!, 'https://teams.microsoft.com')).toMatchObject({ kind: 'meetup-join', meeting: true });
  expect(teamsArg(ZOOM)).toBeNull();
  expect(teamsArg('https://teams.microsoft.com.evil.test/l/meetup-join/19%3ameeting_x%40thread.v2/0')).toBeNull();
});

test('meetingChat: the meeting chat\'s id in a Teams join link', () => {
  expect(meetingChat(TEAMS)).toBe('19:meeting_AbC@thread.v2');
  expect(meetingChat(ZOOM)).toBe('');
});

// Teams' short links (2026-12-23 review): Soroka opens them already (teamsLinks.ts), the calendar's card had no Join for one
test('a Teams short link is a join link too; a look-alike of Zoom\'s host is none', () => {
  const body = (link: string) => parseBodies(`<m:ResponseMessage ResponseClass="Success"><t:CalendarItem><t:ItemId Id="A" ChangeKey="K"/><t:Body BodyType="HTML">&lt;a href="${link}"&gt;x&lt;/a&gt;</t:Body></t:CalendarItem></m:ResponseMessage>`).get('A');
  const SHORT = 'https://teams.microsoft.com/meet/3912345678901?p=AbCdEf';
  expect(body(SHORT)).toBe(SHORT);
  expect(teamsLink(teamsArg(SHORT)!, 'https://teams.microsoft.com')).toMatchObject({ kind: 'meet', meeting: true });
  expect(meetingChat(SHORT)).toBe('');
  expect(body(ZOOM)).toBe(ZOOM);
  expect(body('https://zoom.us/j/5')).toBe('https://zoom.us/j/5');
  expect(body('https://evilzoom.us/j/5')).toBe('');
});

// ---------- the Inbox's new letters ----------
test('lettersRequest: those received after that time, read and not, newest first, with who, what, the first words, the link, read or not and the «To» mark', () => {
  const xml = lettersRequest(new Date('2026-12-23T08:00:00Z'));
  const inOrder = ['<m:FindItem Traversal="Shallow">', '<m:ItemShape>', '<t:FieldURI FieldURI="item:Subject"/>', '<t:FieldURI FieldURI="item:Preview"/>', '<t:FieldURI FieldURI="item:DateTimeReceived"/>',
    '<t:FieldURI FieldURI="item:WebClientReadFormQueryString"/>', '<t:FieldURI FieldURI="message:From"/>', '<t:FieldURI FieldURI="message:IsRead"/>', '<t:ExtendedFieldURI PropertyTag="0x0057" PropertyType="Boolean"/>', '</m:ItemShape>',
    '<m:IndexedPageItemView MaxEntriesReturned="100" Offset="0" BasePoint="Beginning"/>', '<m:Restriction><t:And>',
    '<t:IsGreaterThan><t:FieldURI FieldURI="item:DateTimeReceived"/><t:FieldURIOrConstant><t:Constant Value="2026-12-23T08:00:00.000Z"/></t:FieldURIOrConstant></t:IsGreaterThan>',
    // asked of the server, not sorted out here: 100 newer letters of mailing lists hid the user's own under them
    '<t:IsEqualTo><t:ExtendedFieldURI PropertyTag="0x0057" PropertyType="Boolean"/><t:FieldURIOrConstant><t:Constant Value="true"/></t:FieldURIOrConstant></t:IsEqualTo>', '</t:And></m:Restriction>',
    '<m:SortOrder><t:FieldOrder Order="Descending"><t:FieldURI FieldURI="item:DateTimeReceived"/></t:FieldOrder></m:SortOrder>',
    '<m:ParentFolderIds><t:DistinguishedFolderId Id="inbox"/></m:ParentFolderIds></m:FindItem>'];
  let at = -1;
  for (const part of inOrder) { const next = xml.indexOf(part, at + 1); expect(next, part).toBeGreaterThan(at); at = next; }
});

// the Inbox's own two counts, a small answer: they say whether the letters are worth reading again
test('inboxRequest and parseInbox: the unread and all of the Inbox; an error or another answer: nothing', () => {
  const inOrder = ['<m:GetFolder><m:FolderShape><t:BaseShape>IdOnly</t:BaseShape>', '<t:FieldURI FieldURI="folder:UnreadCount"/>', '<t:FieldURI FieldURI="folder:TotalCount"/>', '</m:FolderShape>',
    '<m:FolderIds><t:DistinguishedFolderId Id="inbox"/></m:FolderIds></m:GetFolder>'];
  let at = -1;
  for (const part of inOrder) { const next = inboxRequest.indexOf(part, at + 1); expect(next, part).toBeGreaterThan(at); at = next; }
  const answer = (how: string, inner: string) => `<s:Envelope><s:Body><m:GetFolderResponse><m:ResponseMessages><m:GetFolderResponseMessage ResponseClass="${how}"><m:Folders><t:Folder><t:FolderId Id="F" ChangeKey="K"/>${inner}</t:Folder></m:Folders></m:GetFolderResponseMessage></m:ResponseMessages></m:GetFolderResponse></s:Body></s:Envelope>`;
  const counts = '<t:TotalCount>1204</t:TotalCount><t:UnreadCount>3</t:UnreadCount>';
  expect([answer('Success', counts), answer('Success', ''), answer('Error', counts), '<html>sign in</html>'].map(parseInbox)).toEqual(['3/1204', '', '', '']);
});

const letter = (kind: string, id: string, inner: string) => `<t:${kind}><t:ItemId Id="${id}" ChangeKey="K"/>${inner}</t:${kind}>`;
const inbox = (items: string, how = 'Success') => `<s:Envelope><s:Body><m:FindItemResponse><m:ResponseMessages><m:FindItemResponseMessage ResponseClass="${how}"><m:RootFolder><t:Items>${items}</t:Items></m:RootFolder></m:FindItemResponseMessage></m:ResponseMessages></m:FindItemResponse></s:Body></s:Envelope>`;
const mark = (to: boolean) => `<t:ExtendedProperty><t:ExtendedFieldURI PropertyTag="0x57" PropertyType="Boolean"/><t:Value>${to}</t:Value></t:ExtendedProperty>`;

test('parseLetters: letters and invitations, not cancellations or answers; who, what and the first words as text', () => {
  const xml = inbox(letter('Message', 'A&amp;1', `<t:Subject>Договір &lt;v2&gt; &amp;quot;на підпис&amp;quot;</t:Subject><t:DateTimeReceived>2026-12-23T08:05:00Z</t:DateTimeReceived>
      <t:WebClientReadFormQueryString>https://mail.example.test/owa/?ItemID=A&amp;exvsurl=1&amp;viewmodel=ReadMessageItem</t:WebClientReadFormQueryString>
      <t:Preview>Доброго дня!&#xD;
&#xD;
  Надсилаю   версію </t:Preview>${mark(true)}<t:IsRead>false</t:IsRead><t:From><t:Mailbox><t:Name>Олена &amp; Ко</t:Name></t:Mailbox></t:From>`)
    + letter('Message', 'B', `<t:Subject>Розсилка</t:Subject><t:DateTimeReceived>2026-12-23T08:04:00Z</t:DateTimeReceived><t:From><t:Mailbox><t:Name>Новини</t:Name></t:Mailbox></t:From>`)
    + letter('MeetingRequest', 'C', `<t:DateTimeReceived>2026-12-23T08:03:00Z</t:DateTimeReceived>${mark(false)}`)
    + letter('MeetingCancellation', 'D', mark(true)) + letter('MeetingResponse', 'E', mark(true)));
  expect(parseLetters(xml)).toEqual([
    { id: 'A&1', from: 'Олена & Ко', subject: 'Договір <v2> &quot;на підпис&quot;', text: 'Доброго дня! Надсилаю версію', at: Date.parse('2026-12-23T08:05:00Z'),
      link: 'https://mail.example.test/owa/?ItemID=A&exvsurl=1&viewmodel=ReadMessageItem', toMe: true, unread: true },
    { id: 'B', from: 'Новини', subject: 'Розсилка', text: '', at: Date.parse('2026-12-23T08:04:00Z'), link: '', toMe: false, unread: false },
    { id: 'C', from: '', subject: '', text: '', at: Date.parse('2026-12-23T08:03:00Z'), link: '', toMe: false, unread: false }]);
  expect(parseLetters(inbox(''))).toEqual([]);
  expect(parseLetters(inbox(letter('Message', 'U', '<t:Subject>\u202Ea\u200Bb</t:Subject><t:DateTimeReceived>2026-12-23T08:05:00Z</t:DateTimeReceived>')))![0]!.subject).toBe('ab'); // nothing that turns the line round
  // a letter that quotes such an answer, a meeting named so: not the answer's own word
  expect(parseLetters(inbox(letter('Message', 'Q', '<t:DateTimeReceived>2026-12-23T08:05:00Z</t:DateTimeReceived><t:Preview>у лозі ResponseClass="Error"</t:Preview>')))?.length).toBe(1);
  expect(parseMeetings(found(item('Q', '<t:Subject>ResponseClass="Error"</t:Subject>')))?.length).toBe(1);
  expect(parseLetters(inbox(letter('Message', 'A', ''), 'Error'))).toBeNull();
  expect(parseLetters('<html>sign in</html>')).toBeNull();
  expect(parseLetters(inbox(letter('Message', 'T', '<t:Subject>без часу</t:Subject>')))).toEqual([]); // no time: it could never be told as new
});

// ---------- letters marked read ----------
// The senders must get no «read» notice of it: the server is told so, by the version that knows the word (Exchange 2013 SP1)
test('readRequest: IsRead set on each letter by its own kind and change key, no read receipt sent, nothing else changed', () => {
  const xml = readRequest([{ kind: 'Message', id: 'A"1', changeKey: 'K&1' }, { kind: 'MeetingRequest', id: 'B', changeKey: 'K2' }]);
  const set = (kind: string) => `<t:Updates><t:SetItemField><t:FieldURI FieldURI="message:IsRead"/><t:${kind}><t:IsRead>true</t:IsRead></t:${kind}></t:SetItemField></t:Updates></t:ItemChange>`;
  expect(xml).toContain('<t:RequestServerVersion Version="Exchange2013_SP1"/>');
  expect(xml).toContain('<m:UpdateItem MessageDisposition="SaveOnly" ConflictResolution="AlwaysOverwrite" SuppressReadReceipts="true"><m:ItemChanges>'
    + `<t:ItemChange><t:ItemId Id="A&quot;1" ChangeKey="K&amp;1"/>${set('Message')}<t:ItemChange><t:ItemId Id="B" ChangeKey="K2"/>${set('MeetingRequest')}</m:ItemChanges></m:UpdateItem>`);
  expect(lettersRequest(new Date())).toContain('Version="Exchange2013"'); // the others as before
});
test('itemsRequest and parseItems: the letters as they are now, by their ids alone; one deleted meanwhile is left out', () => {
  expect(itemsRequest(['A"1', 'B'])).toContain('<m:GetItem><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape></m:ItemShape><m:ItemIds><t:ItemId Id="A&quot;1"/><t:ItemId Id="B"/></m:ItemIds></m:GetItem>');
  const one = (how: string, inner: string) => `<m:GetItemResponseMessage ResponseClass="${how}">${inner}</m:GetItemResponseMessage>`;
  const here = one('Success', `<m:ResponseCode>NoError</m:ResponseCode><m:Items>${letter('Message', 'A&quot;1', '')}</m:Items>`), asked = one('Success', `<m:Items>${letter('MeetingRequest', 'B', '')}</m:Items>`);
  const gone = one('Error', '<m:ResponseCode>ErrorItemNotFound</m:ResponseCode><m:Items/>'), busy = one('Error', '<m:ResponseCode>ErrorServerBusy</m:ResponseCode><m:Items/>');
  const all = (...of: string[]) => `<s:Envelope><s:Body><m:GetItemResponse><m:ResponseMessages>${of.join('')}</m:ResponseMessages></m:GetItemResponse></s:Body></s:Envelope>`;
  expect(parseItems(all(here, gone, asked))).toEqual([{ kind: 'Message', id: 'A"1', changeKey: 'K' }, { kind: 'MeetingRequest', id: 'B', changeKey: 'K' }]);
  expect(parseItems(all(gone))).toEqual([]);
  expect([all(here, busy), all(), '<html>sign in</html>'].map(parseItems)).toEqual([null, null, null]);
  expect([all(here, gone), all(here, busy), all(), '<html>sign in</html>'].map(allDone)).toEqual([true, false, false, false]);
});

// The scan of 2026-12-30: for each tag left open the lazy regex read the whole answer again
test('an answer of tags left open is read in one pass', () => {
  const success = '<m:FindItemResponseMessage ResponseClass="Success">', began = Date.now();
  for (const open of ['<t:CalendarItem>', '<t:CalendarItem><t:Subject>', '<t:Subject ']) expect(parseMeetings(success + open.repeat(300_000))).toEqual([]);
  expect(parseLetters(`${success}<t:Message><t:ItemId Id="1" ChangeKey="2"/>${'<t:From>'.repeat(300_000)}</t:Message>`)).toEqual([]);
  expect(allDone('<m:UpdateItemResponseMessage ResponseClass="Success">'.repeat(100_000))).toBe(false);
  expect(Date.now() - began).toBeLessThan(2000);
});
