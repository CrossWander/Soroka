// Teams links (web+msteams:, msteams:) opened in Soroka (src/teamsLinks.ts): only a page of Soroka's own Teams host, from a
// Teams path; what any web page or program may put in such a link never becomes anything else. Made-up ids throughout.
import { expect, test } from 'vitest';
import { linkInArgv, linkKeys, linkPage, linkVerdict, teamsLink } from '../src/teamsLinks';

const H = 'https://teams.cloud.microsoft/';
const T = '11111111-2222-3333-4444-555555555555';
const ctx = encodeURIComponent(JSON.stringify({ Tid: T })).replace(/%7B/g, '%7b').replace(/%7D/g, '%7d').replace(/%3A/g, '%3a');
const meeting = `/l/meetup-join/19%3ameeting_ABC%40thread.v2/0?context=${ctx}`;

test('teamsLink: a meeting, either scheme, any case', () => {
  const want = { url: H + meeting.slice(1), kind: 'meetup-join', meeting: true, tenants: [T] };
  expect(teamsLink(`msteams:${meeting}`, H)).toEqual(want);
  expect(teamsLink(`WEB+MSTEAMS://teams.microsoft.com${meeting}`, H)).toEqual(want);
  expect(teamsLink(`msteams://Teams.Cloud.Microsoft${meeting}`, H)).toEqual(want);
});
test('teamsLink: the shape the launcher page hands over (recorded 2026-12-14)', () => {
  const tail = `/l/meetup-join/19:meeting_ABC@thread.v2/0?context=${ctx}&anon=true&deeplinkId=00000000-0000-0000-0000-000000000001&launchAgent=join_launcher&type=meetup-join&directDl=true&msLaunch=true&enableMobilePage=true&suppressPrompt=true&fqdn=teams.microsoft.com`;
  expect(teamsLink(`web+msteams:${tail}`, H)).toEqual({ url: H + tail.slice(1), kind: 'meetup-join', meeting: true, tenants: [T] });
});
test('teamsLink: encoded once as a whole', () => {
  expect(teamsLink(`msteams:%2Fl%2Fchat%2F0%2F0%3FtenantId%3D${T}`, H)).toEqual({ url: `${H}l/chat/0/0?tenantId=${T}`, kind: 'chat', meeting: false, tenants: [T] });
});
test('teamsLink: each kind', () => {
  for (const kind of ['meetup-join', 'message', 'chat', 'channel', 'team', 'call', 'file', 'entity'])
    expect(teamsLink(`msteams:/l/${kind}/0/0`, H)).toEqual({ url: `${H}l/${kind}/0/0`, kind, meeting: kind === 'meetup-join', tenants: [] });
  expect(teamsLink('msteams:/meet/123?p=abc', H)).toEqual({ url: `${H}meet/123?p=abc`, kind: 'meet', meeting: true, tenants: [] });
});
test('teamsLink: refused', () => {
  for (const bad of ['msteams://evil.example/l/chat/0/0', 'msteams:/x/chat', 'msteams:/l/admin/0', 'msteams://user:pw@teams.microsoft.com/l/chat/0/0',
    'msteams://teams.microsoft.com:444/l/chat/0/0', 'msteams:/l/chat/0/0#https://evil.example', 'msteams:javascript:alert(1)', 'file:///c:/x', '',
    'https://teams.microsoft.com/l/chat/0/0', 'msteams:/meet/', 'msteams:/l/chat/'])
    expect(teamsLink(bad, H), bad).toBe(null);
});
test('teamsLink: a quote or a switch in the text', () => {
  expect(teamsLink('msteams:/l/chat/0/0?x=" --gpu-launcher=calc', H)?.url).toBe(`${H}l/chat/0/0?x=%22%20--gpu-launcher=calc`);
});
test('linkInArgv', () => {
  expect(linkInArgv(['Soroka.exe', '--allow-file-access', 'msteams:/l/chat/0/0'])).toBe('msteams:/l/chat/0/0');
  expect(linkInArgv(['Soroka.exe', 'WEB+MSTEAMS:/l/chat/0/0'])).toBe('WEB+MSTEAMS:/l/chat/0/0');
  expect(linkInArgv(['Soroka.exe'])).toBe(null);
  expect(linkInArgv(['Soroka.exe', '--mcp'])).toBe(null);
});
test('linkInArgv: a switch after the link is not a link', () => {
  expect(linkInArgv(['Soroka.exe', 'msteams:/l/chat/0/0', '--gpu-launcher=x'])).toBe('msteams:/l/chat/0/0');
});
test('linkVerdict', () => {
  const meet = teamsLink(`msteams:${meeting}`, H)!, chat = (tenant: string | null) => ({ url: `${H}l/chat/0/0`, kind: 'chat', meeting: false, tenants: tenant ? [tenant] : [] });
  expect(linkVerdict(meet, false, T)).toBe('open');
  expect(linkVerdict({ ...meet, tenants: ['other'] }, false, T)).toBe('open'); // another organisation's meeting: a guest's join
  expect(linkVerdict(chat(T), false, T)).toBe('open');
  expect(linkVerdict(chat(T), false, 'other')).toBe('foreign');
  expect(linkVerdict(chat(null), false, T)).toBe('open');
});
test('linkVerdict: a meeting during a call', () => {
  expect(linkVerdict(teamsLink(`msteams:${meeting}`, H)!, true, T)).toBe('inCall');
  expect(linkVerdict({ url: `${H}l/chat/0/0`, kind: 'chat', meeting: false, tenants: [] }, true, T)).toBe('open');
});
test('linkVerdict: an unknown own tenant', () => {
  expect(linkVerdict({ url: `${H}l/chat/0/0`, kind: 'chat', meeting: false, tenants: [T] }, false, null)).toBe('foreign');
});
test('linkKeys: the capable app and nothing of the user\'s choice', () => {
  const got = linkKeys('C:\\A\\Soroka.exe', 'C:\\A\\icon.ico');
  const P = 'Software\\Classes\\Soroka.TeamsLink', C = 'Software\\Soroka\\Capabilities';
  expect(got).toEqual([
    { key: P, name: '', value: 'URL:Teams link' },
    { key: P, name: 'URL Protocol', value: '' },
    { key: P + '\\DefaultIcon', name: '', value: 'C:\\A\\icon.ico' },
    { key: P + '\\shell\\open\\command', name: '', value: '"C:\\A\\Soroka.exe" "%1"' },
    { key: C, name: 'ApplicationName', value: 'Soroka' },
    { key: C, name: 'ApplicationDescription', value: 'Teams in the tray' },
    { key: C + '\\URLAssociations', name: 'web+msteams', value: 'Soroka.TeamsLink' },
    { key: C + '\\URLAssociations', name: 'msteams', value: 'Soroka.TeamsLink' },
    { key: 'Software\\RegisteredApplications', name: 'Soroka', value: C },
  ]);
  expect(got.some(x => /UserChoice|Classes\\(web\+)?msteams($|\\)/i.test(x.key))).toBe(false);
});
test('linkPage: Teams\' web join, never the launcher page (/l/… there fires web+msteams: at once)', () => {
  expect(linkPage(teamsLink(`msteams:${meeting}`, H)!)).toBe(`${H}v2/?meetingjoin=true#${meeting}`);
  expect(linkPage(teamsLink('msteams:/meet/123?p=abc', H)!)).toBe(`${H}v2/?meetingjoin=true#/meet/123?p=abc`);
  expect(linkPage(teamsLink(`msteams:/l/chat/0/0?tenantId=${T}`, H)!)).toBe(`${H}v2/#/l/chat/0/0?tenantId=${T}`);
});
test('linkVerdict: a call link during a call (a second call in the chats page: two live microphones; review 2026-12-14)', () => {
  const call = teamsLink('msteams:/l/call/0/0?users=bob@example.com', H)!;
  expect(linkVerdict(call, true, T)).toBe('inCall');
  expect(linkVerdict(call, false, T)).toBe('open');
});
test('teamsLink: every tenant a link names, in any case (review 2026-12-14)', () => {
  const O = 'AAAAAAAA-0000-0000-0000-000000000000';
  expect(teamsLink(`msteams:/l/chat/0/0?tenantId=${T}&tenantId=${O}`, H)!.tenants).toEqual([T, O.toLowerCase()]);
  expect(teamsLink(`msteams:/l/chat/0/0?TenantId=${O}`, H)!.tenants).toEqual([O.toLowerCase()]);
  expect(teamsLink(`msteams:/l/message/0/0?tenantId=${T}&context=${encodeURIComponent(JSON.stringify({ Tid: O }))}`, H)!.tenants).toEqual([T, O.toLowerCase()]);
  expect(linkVerdict(teamsLink(`msteams:/l/chat/0/0?tenantId=${T}&tenantId=${O}`, H)!, false, T)).toBe('foreign');
  expect(linkVerdict(teamsLink(`msteams:/l/chat/0/0?tenantId=${T.toUpperCase()}`, H)!, false, T)).toBe('open');
});
test('teamsLink: an encoded separator in the path (a router decoding it could turn a chat into a meeting)', () => {
  for (const bad of ['msteams:/l/chat/%2e%2e%2fmeetup-join%2f0', 'msteams:/l/chat/0%5c..%5cmeetup-join/0', 'msteams:/l/chat/%2E%2E/x'])
    expect(teamsLink(bad, H), bad).toBe(null);
});
