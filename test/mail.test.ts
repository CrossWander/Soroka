// The mail's calendar (src/mail.ts): the login kept encrypted, checked against the mail before it is saved, and every EWS
// request signed with it — answered once per request and only for the mail's own host. Made-up address and login only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';

type Info = { isProxy: boolean; host: string; scheme?: string };
const h = vi.hoisted(() => ({ reqs: [] as any[], answer: (_r: any): unknown => undefined, crypt: true, logs: [] as string[],
  handlers: {} as Record<string, (...a: any[]) => any>, dir: '', sender: {} }));
vi.mock('electron', () => {
  class Req {
    headers: Record<string, string> = {}; body = ''; on_: Record<string, (...a: any[]) => void> = {}; aborted = false; logins: unknown[][] = [];
    constructor(public opts: any) { h.reqs.push(this); }
    setHeader(k: string, v: string) { this.headers[k] = v; }
    on(ev: string, fn: (...a: any[]) => void) { this.on_[ev] = fn; return this; }
    write(b: string) { this.body += b; }
    end() { queueMicrotask(() => void h.answer(this)); }
    abort() { this.aborted = true; }
    login(info: Info) { return new Promise(r => this.on_.login(info, (...a: unknown[]) => { this.logins.push(a); r(a); })); }
    respond(status: number, text: string) {
      const hs: Record<string, (...a: any[]) => void> = {}, res = { statusCode: status, on(ev: string, fn: (...a: any[]) => void) { hs[ev] = fn; return res; } };
      this.on_.response(res); hs.data?.(Buffer.from(text)); hs.end?.();
    }
  }
  return { net: { request: (o: any) => new Req(o) },
    safeStorage: { isEncryptionAvailable: () => h.crypt, encryptString: (s: string) => Buffer.from(`enc:${s}`), decryptString: (b: Buffer) => b.toString().slice(4) } };
});
vi.mock('../src/base', () => ({ file: (n: string) => path.join(h.dir, n), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message,
  handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/panel', () => ({ settingsView: { webContents: h.sender }, settingsPage: 'settings' }));
h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-mail-test-'));
afterAll(() => fs.rmSync(h.dir, { recursive: true, force: true }));
const mail = await import('../src/mail');

const LOGIN = { url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', password: 'Secr3t!' };
const OK = '<s:Envelope><s:Body><m:FindItemResponseMessage ResponseClass="Success"><t:Items></t:Items></m:FindItemResponseMessage></s:Body></s:Envelope>';
const HOST = { isProxy: false, host: 'mail.example.test', scheme: 'ntlm' };
const save = (v: unknown, sender: unknown = h.sender) => h.handlers['mail:loginSet']({ sender }, v);
const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(h.dir, 'mail-login.bin'), 'utf8').slice(4)); } catch { return null; } };

test('saved only once the mail took it: encrypted, the request to EWS on the mail\'s host, in a session of its own', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  const r = h.reqs.at(-1);
  expect(r.opts).toMatchObject({ method: 'POST', url: 'https://mail.example.test/EWS/Exchange.asmx', redirect: 'error', partition: 'mail' });
  expect(r.headers['Content-Type']).toBe('text/xml; charset=utf-8');
  expect(r.body).toContain('<m:CalendarView');
  expect(r.logins).toEqual([['EXAMPLE\\user', 'Secr3t!']]);
  expect(saved()).toEqual(LOGIN);
  expect(await h.handlers['mail:login']()).toEqual({ user: 'EXAMPLE\\user', host: 'mail.example.test', bad: false });
  h.answer = async r => { await r.login(HOST); r.respond(200, 'answer'); };
  expect(await mail.ews('<x/>')).toEqual({ status: 200, text: 'answer' }); // later requests signed with the saved login
  expect(h.reqs.at(-1).body).toBe('<x/>');
});

test('one answer to the login per request; none to a proxy or another host: a refused password is never sent again', async () => {
  h.answer = async r => { await r.login(HOST); await r.login(HOST); r.respond(401, ''); };
  await expect(save({ ...LOGIN, password: 'wrong' })).rejects.toThrow('set.mailRefused');
  expect(h.reqs.at(-1).logins).toEqual([['EXAMPLE\\user', 'wrong'], []]);
  expect(saved()).toEqual(LOGIN); // the one saved before stays
  h.answer = async r => { await r.login({ isProxy: true, host: 'mail.example.test' }); await r.login({ isProxy: false, host: 'other.example.test' }); r.respond(401, ''); };
  await mail.ews('<x/>');
  expect(h.reqs.at(-1).logins).toEqual([[], []]);
});

test('not saved: no answer in 15 s (no VPN), no encryption, another page', async () => {
  fs.rmSync(path.join(h.dir, 'mail-login.bin'), { force: true });
  vi.useFakeTimers();
  h.answer = () => {};
  const p = save(LOGIN);
  const failed = expect(p).rejects.toThrow('set.mailAway');
  await vi.advanceTimersByTimeAsync(15_000);
  await failed;
  expect(h.reqs.at(-1).aborted).toBe(true);
  vi.useRealTimers();
  h.crypt = false;
  const n = h.reqs.length;
  await expect(save(LOGIN)).rejects.toThrow('set.mailNoCrypt');
  h.crypt = true;
  await save(LOGIN, { other: true });
  expect([h.reqs.length, saved()]).toEqual([n, null]);
  expect(await mail.ews('<x/>')).toBeNull(); // nothing saved: nothing sent
  expect(h.reqs.length).toBe(n);
});

test('removed: no login; the log never names the login, the password or the address', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  await save('');
  expect([saved(), await h.handlers['mail:login']()]).toEqual([null, null]);
  expect(h.logs.join('\n')).not.toMatch(/EXAMPLE|Secr3t|wrong|example\.test/);
  expect(h.logs).toContain('mail: login saved');
  expect(h.logs).toContain('mail: login removed');
});
