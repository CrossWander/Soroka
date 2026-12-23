// The work mail's calendar (on-premises Exchange, over EWS): the user's login kept encrypted, every request signed with it.
// The server takes NTLM only (2026-12-23: 401 with Negotiate and NTLM, no Basic), and this Windows account is not in the
// mail's domain: Chromium signs in with the login given on the request's 'login' event.
import { net, safeStorage } from 'electron';
import fs from 'node:fs';
import { file, log, handle } from './base';
import { t } from './i18n';
import { settingsView, settingsPage } from './panel';
import { ewsUrl, calendarRequest, parseMeetings } from './ews';

// The login: encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), in a file of its own; never
// in the settings, never in plain text, never in the log, never shown back. Sent only to the mail's own host.
type Login = { url: string; user: string; password: string };
const LOGIN = file('mail-login.bin');
function saved(): Login | undefined {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(LOGIN))); } catch { return undefined; }
}
// the saved password refused (mail.ts' reads stop till it is saved again: repeated refusals could lock the account)
let bad = false;
export const mailBad = () => bad;
export const setMailBad = (on: boolean) => { bad = on; };

// A SOAP request to EWS with this login: the answer, or null with none in 15 s (no VPN) or a failed request. The login is
// given once per request (a second ask means it was refused: never sent again), only to the mail's host, never a proxy;
// a redirect fails the request.
function post(login: Login, body: string): Promise<{ status: number; text: string } | null> {
  return new Promise(resolve => {
    let url: string, host: string;
    try { url = ewsUrl(login.url); host = new URL(url).hostname; } catch { return resolve(null); }
    const req = net.request({ method: 'POST', url, redirect: 'error', partition: 'mail' });
    const timer = setTimeout(() => { req.abort(); resolve(null); }, 15_000);
    let asked = false;
    req.on('login', (info, answer) => {
      if (asked || info.isProxy || info.host !== host) return answer();
      asked = true;
      answer(login.user, login.password);
    });
    req.on('response', res => {
      const chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', () => { clearTimeout(timer); resolve(null); });
    req.setHeader('Content-Type', 'text/xml; charset=utf-8');
    req.write(body);
    req.end();
  });
}
export const ews = (body: string) => { const login = saved(); return login ? post(login, body) : Promise.resolve(null); };

handle('mail:login', () => {
  const s = saved();
  if (!s) return null;
  try { return { user: s.user, host: new URL(s.url).hostname, bad }; } catch { return null; }
});
// Saves a login the mail takes ('' removes it): one read of today's meetings with it first. Only from the settings page.
handle('mail:loginSet', async (e, value) => {
  if (e.sender !== settingsView?.webContents || settingsPage !== 'settings') return; // the guide shares the layer, not this
  if (value === '') fs.rmSync(LOGIN, { force: true });
  else {
    const login = { url: String(value.url).trim(), user: String(value.user).trim(), password: String(value.password) };
    try { ewsUrl(login.url); } catch { throw new Error(t('set.mailUrlBad')); }
    if (!login.user || !login.password) throw new Error(t('set.mailRefused'));
    if (!safeStorage.isEncryptionAvailable()) throw new Error(t('set.mailNoCrypt')); // never kept in plain text instead
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const r = await post(login, calendarRequest(day, new Date(day.getTime() + 86_400_000)));
    if (r?.status === 401) { log('mail: sign-in refused'); throw new Error(t('set.mailRefused')); }
    if (!r || r.status !== 200 || !parseMeetings(r.text)) { log(`mail: not reachable${r ? ` (${r.status})` : ''}`); throw new Error(t('set.mailAway')); }
    fs.writeFileSync(LOGIN, safeStorage.encryptString(JSON.stringify(login)), { mode: 0o600 });
  }
  bad = false;
  log(value === '' ? 'mail: login removed' : 'mail: login saved');
});
