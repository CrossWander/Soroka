import { expect, test } from 'vitest';
import { DESKTOP_LINK, WEB_LINK } from '../src/teams';

// What a page may hand to Windows from a chat: Office's own links ("Open in the desktop app"), always to a document on the
// web, and an e-mail address; no other program, no file or share, no script.
test('Office documents and mail go to their programs; nothing else does', () => {
  for (const ok of ['ms-word:ofe|u|https://x.sharepoint.com/a.docx', 'ms-excel:ofv|u|https://x/b.xlsx', 'ms-powerpoint:ofe|u|https://x/c.pptx',
    'ms-word:ofe|or|ChatFiles|cid|1a2b|ct|1764900000000|u|https://x.sharepoint.com/a.docx', // the long form Teams builds
    'ms-visio:https://x/d.vsdx', 'onenote:https://x/e', 'mailto:someone@example.com', 'MAILTO:a@b.c']) expect(DESKTOP_LINK.test(ok)).toBe(true);
  for (const no of ['javascript:alert(1)', 'file:///C:/Windows/system32/calc.exe', 'ms-settings:privacy', 'msteams:/l/chat', 'search-ms:query=x',
    'ms-wordx:foo', 'xmailto:a@b.c', 'vbscript:x']) expect(DESKTOP_LINK.test(no)).toBe(false);
});

// The scheme alone lets anything after it through: a file, a share (an outside host over SMB), a second document after the first
test('an Office link opens a document on the web only', () => {
  for (const no of ['ms-word:ofe|u|file://evil.example/s/a.docx', 'onenote:\\\\evil.example\\s\\n.one', 'ms-excel:ofe|u|\\\\host\\s\\b.xlsx',
    'ms-word:ofe|u|file://e/a.docx|u|https://x/a.docx', 'ms-word:ofe|u|https://x/a.docx|u|file://e/b.docx', 'ms-word:ofe|u|http://x/a.docx',
    'ms-word:file:///C:/a.docx', 'ms-powerpoint:ofe|u|']) expect(DESKTOP_LINK.test(no), no).toBe(false);
});

// Office reads %7C as "|" and %5C as "\" (Chromium escapes the real ones so before it starts Office), and takes the first "u"
test('an encoded or hidden second target is refused too', () => {
  for (const no of ['ms-word:ofe|u|https://x.sharepoint.com/a.docx%7Cu%7C%5C%5Cevil.example%5Cs%5Cb.docx', 'ms-word:ofe|u|https://x/a.docx%5c..%5cb',
    'ms-word:ofe|or|x%7Cu%7C%5C%5Cevil%5Cs%5Cb.docx|u|https://x/a.docx', 'ms-word:ofe|%75|file://evil.example/s/b.docx|u|https://x/a.docx',
    'ms-word:ofe|or|u|file://evil.example/s/b.docx|x|u|https://x/a.docx', 'ms-word:ofe|s|\\\\evil.example\\s|u|https://x/a.docx'])
    expect(DESKTOP_LINK.test(no), no).toBe(false);
});

// An address from someone's message, opened by the nest: a web page in the app's window or the browser, nothing else
test('a link from a message opens only as a web page', () => {
  for (const ok of ['https://example.com/a?b=1&c=2', 'HTTP://x.example/', 'http://x']) expect(WEB_LINK.test(ok), ok).toBe(true);
  for (const no of ['javascript:alert(1)', 'file:///C:/x', 'ms-word:ofe|u|https://x/a.docx', 'mailto:a@b.c', '//example.com', ' https://x', 'https://x y',
    'https://x\nfile:///c', '']) expect(WEB_LINK.test(no), no).toBe(false);
});

// A web page that did not load: Electron draws no error page, the window stayed white (2026-12-11, a site of the company's
// network without VPN). Soroka shows its own: the address and the error as text, a link to try again, no script.
test('failPage: the magpie, the address and the error as text, escaped; «try again» opens the same address; nothing runs', async () => {
  const { failPage } = await import('../src/failPage');
  const words = { title: 'Сторінка не відкрилася', hint: 'Немає мережі', retry: 'Спробувати ще' };
  const url = 'https://intra.example.com/a?b=1&c="><script>alert(1)</script>';
  const pic = 'data:image/svg+xml;base64,AAAA';
  const html = decodeURIComponent(failPage(url, 'ERR_NAME_NOT_RESOLVED', words, pic).replace(/^data:text\/html;charset=utf-8,/, ''));
  expect(html).not.toMatch(/<script/i);
  expect(html).toContain('https://intra.example.com/a?b=1&amp;c=&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(html).toContain('<a href="https://intra.example.com/a?b=1&amp;c=&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">Спробувати ще</a>');
  expect(html).toContain('ERR_NAME_NOT_RESOLVED');
  expect(html).toContain('<title>intra.example.com</title>');
  expect(html).toContain(`<img src="${pic}" alt="">`);
  expect(html).toMatch(/Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"/);
  expect(failPage('file:///C:/x', 'ERR_X', words, pic)).not.toContain('href'); // only a web page is offered again
});
