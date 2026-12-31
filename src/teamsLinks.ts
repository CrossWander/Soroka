// Teams links that Windows hands to Soroka once the user picked it for them (web+msteams: from Teams' launcher page in the
// browser, msteams: from programs): apart from Electron, tested alone (test/teamsLinks.test.ts). Any web page or program can
// launch such a link with any text, so only a Teams path becomes a page, and only on Soroka's own Teams host (TEAMS_URL):
// another origin would have no sign-in and none of Teams' local data.
// The launcher's link (2026-12-14): web+msteams:/l/meetup-join/19:meeting_…@thread.v2/0?context={"Tid":…}&…&fqdn=teams.microsoft.com
export type TeamsLink = { url: string; kind: string; meeting: boolean; tenants: string[] };

const SCHEME = /^(web\+msteams|msteams):/i;
const HOSTS = ['teams.microsoft.com', 'teams.cloud.microsoft'];
const KINDS = ['meetup-join', 'message', 'chat', 'channel', 'team', 'call', 'file', 'entity'];
const MEETINGS = ['meetup-join', 'meet'];

export function teamsLink(arg: string, host: string): TeamsLink | null {
  const scheme = SCHEME.exec(arg);
  if (!scheme) return null;
  let rest = arg.slice(scheme[0].length);
  if (/^%2f/i.test(rest)) { try { rest = decodeURIComponent(rest); } catch { return null; } } // encoded once as a whole
  const named = /^\/\/([^/?#]*)/.exec(rest); // a host named in the link: a Teams one only, and dropped
  if (named) {
    if (!HOSTS.includes(named[1].toLowerCase())) return null;
    rest = rest.slice(named[0].length);
  }
  if (!rest.startsWith('/') || rest.startsWith('//')) return null;
  if (/%(2e|2f|5c)/i.test(rest.split(/[?#]/)[0])) return null; // an encoded separator: a router decoding it could move the path
  let url: URL;
  try { url = new URL(rest, host); } catch { return null; }
  if (url.origin !== new URL(host).origin || url.username || url.password || url.port || url.hash) return null;
  const path = /^\/l\/([\w-]+)\/./.exec(url.pathname), meet = /^\/meet\/[^/]+\/?$/.test(url.pathname);
  const kind = path && KINDS.includes(path[1]) ? path[1] : meet ? 'meet' : '';
  if (!kind) return null;
  return { url: url.href, kind, meeting: MEETINGS.includes(kind), tenants: tenantsOf(url) };
}
// every organisation a link names, lower case: each tenantId=… (any case of the name), and Tid in its context={…}
function tenantsOf(url: URL) {
  const ids = [...url.searchParams].filter(([k]) => k.toLowerCase() === 'tenantid').map(([, v]) => v);
  try { ids.push((JSON.parse(url.searchParams.get('context') ?? '') as { Tid?: string }).Tid ?? ''); } catch { /* no context */ }
  return [...new Set(ids.filter(Boolean).map(id => id.toLowerCase()))];
}
// The page Teams' page loads for it: Teams' own web join (what its launcher's «Continue in this browser» opens), never the
// link's /l/… itself: that is the launcher page, which hands the link to an app (web+msteams:) as it loads (2026-12-14).
// Teams' router takes no link into a loaded page (pushState, the hash: tried 2026-12-14), so this is a load. A meeting goes by Teams' own
// command instead where it can (linkHandler.ts joinHere).
export function linkPage(link: TeamsLink) {
  const u = new URL(link.url);
  return `${u.origin}/v2/${link.meeting ? '?meetingjoin=true' : ''}#${u.pathname}${u.search}`;
}
// the link among the start's arguments: a whole argument that begins with the scheme, never part of one
export const linkInArgv = (argv: string[]) => argv.find(a => SCHEME.test(a)) ?? null;
// a link that starts a call of its own: a meeting, or a call (l/call)
export const takesCall = (link: TeamsLink) => link.meeting || link.kind === 'call';
// what to do with it: a meeting or a call not while a call is on (a second one would keep a second live microphone); a
// chat, a channel or the like of another organisation not at all (it could move Soroka's one page there). An own tenant
// not read counts as another one.
export function linkVerdict(link: TeamsLink, inCall: boolean, myTenant: string | null): 'open' | 'inCall' | 'foreign' {
  if (takesCall(link) && inCall) return 'inCall';
  if (link.meeting) return 'open';
  return link.tenants.some(t => t !== myTenant?.toLowerCase()) ? 'foreign' : 'open';
}
// Soroka as an app that can open these links (HKCU, no admin): Windows then offers it where the user picks one (the browser's
// «Choose another app», Settings → Default apps → by protocol). Never the user's choice itself (UserChoice) nor the
// protocols' own keys (Software\Classes\web+msteams, msteams): they are the user's pick and the Teams package's claim.
// "%1" last: Electron refuses Chromium switches put after a link on the command line.
export function linkKeys(exe: string, icon: string): { key: string; name: string; value: string }[] {
  const P = 'Software\\Classes\\Soroka.TeamsLink', C = 'Software\\Soroka\\Capabilities';
  return [
    { key: P, name: '', value: 'URL:Teams link' },
    { key: P, name: 'URL Protocol', value: '' },
    { key: `${P}\\DefaultIcon`, name: '', value: icon },
    { key: `${P}\\shell\\open\\command`, name: '', value: `"${exe}" "%1"` },
    { key: C, name: 'ApplicationName', value: 'Soroka' },
    { key: C, name: 'ApplicationDescription', value: 'Teams in the tray' },
    { key: `${C}\\URLAssociations`, name: 'web+msteams', value: 'Soroka.TeamsLink' },
    { key: `${C}\\URLAssociations`, name: 'msteams', value: 'Soroka.TeamsLink' },
    { key: 'Software\\RegisteredApplications', name: 'Soroka', value: C },
  ];
}
