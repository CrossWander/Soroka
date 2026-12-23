// The mail's calendar over EWS (src/ews.ts): the requests and the reading of their answers, on made-up answers only.
import { expect, test } from 'vitest';
import { ewsUrl, calendarRequest, bodiesRequest, parseMeetings, parseBodies, teamsArg, meetingChat } from '../src/ews';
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
