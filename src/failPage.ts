// The page a window of the app shows when a web page did not load (session.ts): Electron draws no error page of its own, the
// window stayed white (2026-12-11, a site of the company's network without VPN). The address and the error as text, a link
// to try the same address again (a web page only: WEB_LINK), no script. Pure, for test/links.test.ts.
import { WEB_LINK } from './teams';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!);

export function failPage(url: string, error: string, words: { title: string; hint: string; retry: string }) {
  const host = URL.parse(url)?.host || url.split(':')[0];
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(host)}</title><style>:root{color-scheme:light dark}body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 24px}
h1{font-size:20px;font-weight:600;margin:0 0 12px}p{margin:8px 0}.url{overflow-wrap:anywhere;user-select:all;opacity:.75}code{font-size:12px;opacity:.75}</style>
<h1>${esc(words.title)}</h1><p class="url">${esc(url)}</p><p>${esc(words.hint)}</p><p><code>${esc(error)}</code></p>
${WEB_LINK.test(url) ? `<p><a href="${esc(url)}">${esc(words.retry)}</a></p>` : ''}`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
