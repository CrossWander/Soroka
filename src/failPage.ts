// The page a window of the app shows when a web page did not load (session.ts): Electron draws no error page of its own, the
// window stayed white (2026-12-11, a site of the company's network without VPN). As the panel's empty screens: the magpie on
// its branch (picture: icon.ts magpiePicture), the words, the address, «try again» to the same address (a web page only:
// WEB_LINK), the error small. The panel's colours, light and dark. No script; the picture is the only thing loaded. Pure, for
// test/links.test.ts.
import { WEB_LINK } from './teams';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!);
const STYLE = `:root{color-scheme:light dark;--bg:#f6f6f4;--fg:#1d1d1b;--muted:#6b6b66;--accent:#5b5fc7;--on-accent:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#1f1f1e;--fg:#ececea;--muted:#a0a09a;--accent:#8f95ff;--on-accent:#16171d}}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--fg);font:14px/1.5 "Segoe UI",system-ui,sans-serif}
main{max-width:520px;margin:0 auto;padding:20vh 24px 0;text-align:center}img{width:200px;margin-bottom:14px}
h1{font-size:20px;font-weight:600;margin:0 0 6px}p{color:var(--muted);margin:6px 0}.url{font-size:13px;overflow-wrap:anywhere;user-select:all}
a{display:inline-block;margin-top:18px;background:var(--accent);color:var(--on-accent);text-decoration:none;border-radius:6px;padding:6px 16px;font-weight:600}
code{font-size:12px;color:var(--muted)}`;

export function failPage(url: string, error: string, words: { title: string; hint: string; retry: string }, picture: string) {
  const host = URL.parse(url)?.host || url.split(':')[0];
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${esc(host)}</title><style>${STYLE}</style>
<main><img src="${esc(picture)}" alt=""><h1>${esc(words.title)}</h1><p>${esc(words.hint)}</p><p class="url">${esc(url)}</p>
${WEB_LINK.test(url) ? `<a href="${esc(url)}">${esc(words.retry)}</a>` : ''}<p><code>${esc(error)}</code></p></main>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
