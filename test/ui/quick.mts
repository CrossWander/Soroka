// electron test/ui/quick.mts [page.html]: the quick view of the chats during a call (web/quick) against a stand-in of the app
// (lib.mts), the built page by default. Rows are the list's .row, found by their title; the open chat by its header.
import { run, lit } from './lib.mts';
import fixture from './fixture.json' with { type: 'json' };
import fs from 'fs';
import path from 'path';
// keepLook's script for Teams' page as main has it (the built src/quickView.ts), run on a stand-in of Teams' page below
const READ = eval(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'dist', 'quickView.js'), 'utf8').match(/const READ = (`[^`]*`);/)![1]);
// Teams' page, dark, as far as the bubbles go (2026-12-18, recorded: the view's had no padding or corners, the user's none):
// another's bubble painted by its outer box, an inner box in the same colour with no padding; one with a quote; the user's
// painted by a layer beside the text's box, which has the chat's colour
const TEAMS = `<div class="fui-FluentProvider" style="font: 14px/20px 'Segoe UI'; color: #fff; background: #1f1f1f">
  <div data-tid="title-bar" style="height: 48px; background: #0a0a0a"></div>
  <div style="display: flex"><div data-tid="app-layout-area--nav" style="width: 68px; height: 700px; background: #0a0a0a"></div>
  <div data-tid="message-pane-list-viewport" style="flex: 1; height: 700px; padding: 16px 60px; background: #1f1f1f">
    <div data-tid="chat-pane-message" data-mid="1" class="fui-ChatMessage"><div class="fui-ChatMessage__body" style="display: inline-block; padding: 8px 16px; border-radius: 6px; background: #292929">
      <div id="content-1" style="background: #292929"><blockquote style="margin: 3px 0 5px; padding: 7px 12px; border: 1px solid #3d3d3d"><b>Іван</b><p>звіт</p></blockquote>ок</div></div></div>
    <div data-tid="chat-pane-message" data-mid="2" class="fui-ChatMessage"><div class="fui-ChatMessage__body" style="display: inline-block; padding: 8px 16px; border-radius: 6px; background: #292929">
      <div id="content-2" style="max-width: 298px; background: #292929">Довге повідомлення, що не влазить в один рядок і переноситься на другий рядок тексту</div></div></div>
    <div data-tid="chat-pane-message" data-mid="3" class="fui-ChatMyMessage" style="text-align: right"><div style="position: relative; display: inline-block; padding: 8px 16px">
      <div style="position: absolute; inset: 0; border-radius: 6px; background: #2b2b40"></div><div id="content-3" style="position: relative; background: #1f1f1f">моє</div></div></div>
    <div data-tid="chat-pane-message" data-mid="4" class="fui-ChatMyMessage"><div class="fui-ChatMyMessage__body" style="display: inline-block; padding: 8px 16px; border-radius: 6px; background: #2b2b40">
      <div id="content-4">варіант 2<img alt="" style="display: block; width: 700px; height: 40px"><img alt="" style="display: block; width: 700px; height: 40px"></div></div></div>
    <div style="display: flex; justify-content: flex-end"><div id="message-5" data-tid="chat-pane-message" data-mid="5" class="fui-ChatMyMessage__body" style="max-width: calc(100% - 140px); padding: 7px 16px 9px; border-radius: 6px; background: #2b2b40">
      <div id="content-5">${'Довга відповідь, що переноситься на кілька рядків. '.repeat(20)}</div></div></div>
  </div></div></div>`;

run('dist/ui/quick/index.html', "!!document.querySelector('.row')", ({ T, sleep, js, load, shown, click, called, emit, check }) => {
const row = (title: string) => `[...document.querySelectorAll('.row')].find(r => r.querySelector('.n span').textContent === ${JSON.stringify(title)})`;
const head = () => js(`document.querySelector('.head b').textContent`);
const texts = () => js(`[...document.querySelectorAll('.msgs .bub')].map(b => b.innerText)`);
const pick = async (title: string) => { await js(`${row(title)}.click()`); await sleep(300); };

return {
  async list() {
    await load();
    const titles = await js(`[...document.querySelectorAll('.row .n span')].map(s => s.textContent)`);
    const weight = await js(`+getComputedStyle(${row('Олена Приклад')}.querySelector('.n span')).fontWeight`);
    const [bright, dim] = await js(`[${row('Олена Приклад')}, ${row('Марія Коваль')}].map(r => getComputedStyle(r.querySelector('.n span')).color)`);
    const dot = bright !== dim; // as Teams: an unread chat bold and bright, a read one dim; no dot
    const at = await js(`${row('Дейлі команди')}.querySelector('.at')?.textContent`);
    const sel = await js(`${row('Проєкт · Каса')}.classList.contains('sel')`);
    check('the list, newest first, as Teams draws it: unread bold and bright, a mention with @, the open chat marked',
      titles.join('|') === 'Олена Приклад|Проєкт · Каса|Дейлі команди|Іван Петренко|Марія Коваль|(ви)|Підтримка POS' && weight >= 600 && dot && at === '@' && sel,
      JSON.stringify({ titles, weight, dot, at, sel }));
  },
  async open() {
    await load();
    const all = await texts();
    const mine = await js(`(m => getComputedStyle(m).alignSelf)(document.querySelector('.m.mine'))`);
    const quote = await js(`document.querySelector('.q')?.innerText.replace(/\\s+/g, ' ')`);
    // a quote's author as Teams writes it (recorded 2026-12-18): the name, the user's too
    const seen = [quote === 'Марко Приклад Звіт допишу після дейлі', await shown('👍 2'), await shown(T('quick.image')), await shown(T('quick.loading')), await shown(T('quick.today'))];
    check('the open chat: its title, the 4 messages, the user\'s on the right, a quote, a reaction, a picture, the loading line, the day',
      (await head()) === 'Проєкт · Каса' && all.length === 4 && all[0].includes('Тести на препроді зелені') && all[1].includes('Звіт допишу після дейлі 👍')
      && all[3].includes('Ок. Тоді реліз переносимо на четвер.') && mine === 'flex-end' && seen.every(Boolean), JSON.stringify({ all, mine, seen, quote }));
  },
  async another() {
    await load();
    await pick('Олена Приклад');
    const asked = await called('quick:messages'), picked = await called('quick:pick');
    const all = await texts();
    check('another chat clicked: its messages are asked for, Teams is told to open it, it shows with its file',
      asked.some(a => a[0] === 'c1') && JSON.stringify(picked) === JSON.stringify([['c1']]) && (await head()) === 'Олена Приклад'
      && all.length === 1 && all[0].includes('Глянь, будь ласка, оновлений макет') && (await shown('📎 макет-v3.pdf'))
      && (await js(`${row('Олена Приклад')}.classList.contains('sel')`)), JSON.stringify({ asked, picked, all }));
  },
  async keys() { // review minor 2026-12-18: the chats by the keyboard too, as Teams' list
    await load();
    const got = await js(`(r => { r.focus(); r.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return { tab: r.tabIndex, focused: document.activeElement === r }; })(${row('Олена Приклад')})`);
    await sleep(300);
    const picked = await called('quick:pick');
    check('keys: a chat row takes the focus, Enter opens it as a click',
      got.tab === 0 && got.focused && JSON.stringify(picked) === JSON.stringify([['c1']]) && (await head()) === 'Олена Приклад', JSON.stringify({ got, picked }));
  },
  async card() { // review minor 2026-12-18: a card's chat clicked while the view is up shows in it; Teams already has it (no pick)
    await load();
    await emit('quick:open', 'c1');
    await sleep(300);
    const asked = (await called('quick:messages')).length;
    await emit('quick:open', 'c1'); // the one shown: nothing asked again
    await sleep(300);
    const again = (await called('quick:messages')).length, picked = await called('quick:pick');
    check('card: a card\'s chat shows in the view, not picked again for Teams; the one shown changes nothing',
      (await head()) === 'Олена Приклад' && again === asked && picked.length === 0, JSON.stringify({ asked, again, picked }));
  },
  async empty() { // Review Focus 2: no messages saved, the compose line still at the bottom
    await load();
    await pick('Марія Коваль');
    const n = await js(`document.querySelectorAll('.msgs .m').length`);
    const low = await js(`(c => c.getBoundingClientRect().bottom > innerHeight - 40)(document.querySelector('.compose'))`);
    check('a chat with no messages: an empty message area, the loading line at the bottom',
      (await head()) === 'Марія Коваль' && n === 0 && (await shown(T('quick.loading'))) && low, JSON.stringify({ n, low }));
  },
  async unread() { // Review Focus 1: a chat not read keeps what was shown, and Teams' target with it
    await load();
    await pick('Іван Петренко');
    const all = await texts(), picked = await called('quick:pick');
    check('a chat not read keeps what was shown',
      (await head()) === 'Проєкт · Каса' && all.length === 4 && picked.length === 0 && (await js(`${row('Проєкт · Каса')}.classList.contains('sel')`)),
      JSON.stringify({ all, picked }));
  },
  async note() { // 2026-12-18, picture C: «Teams is still loading — view only» as Teams' own bar under the chat's header, over the
    // messages (nothing moves); the compose box says when a reply can go; no band under the title bar drawing Teams' header
    await load(undefined, { quick: { band: 0 } });
    const got = await js(`(q => ({ note: q('.note')?.innerText.trim(), below: q('.note').getBoundingClientRect().top >= q('.head').getBoundingClientRect().bottom,
      over: getComputedStyle(q('.note')).position, compose: q('.compose').innerText.trim(), band: q('.band').getBoundingClientRect().height }))(s => document.querySelector(s))`);
    await load();
    const band = await js(`document.querySelector('.band').getBoundingClientRect().height`);
    check('note: Teams\' bar under the chat\'s header over the messages, the reply line below; no band under Teams\' header, 16 px under the strip',
      got.note === T('quick.note') && got.below && got.over === 'absolute' && got.compose === T('quick.loading') && got.band === 0 && band === 16, JSON.stringify({ got, band }));
  },
  async spot() { // 2026-12-18: the messages scrolled up — the first one in sight and how far down its bubble sits, for Teams to
    // open the chat there; back at the newest, none
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, at: 3_600_000 + i * 60_000, author: 'Іван Петренко', mine: false, text: `Повідомлення ${i}`, images: 0, files: [], reactions: [] }));
    await load(undefined, { quickMsgs: { c2: many } });
    await js(`document.querySelector('.msgs').scrollTop = 300`);
    await sleep(400);
    const [want] = await js(`(b => { const top = b.getBoundingClientRect().top, m = [...b.querySelectorAll('.m')].find(e => e.querySelector('.bub').getBoundingClientRect().top >= top);
      return [[m.dataset.mid, Math.round(m.querySelector('.bub').getBoundingClientRect().top - top)]]; })(document.querySelector('.msgs'))`);
    await js(`(b => { b.scrollTop = b.scrollHeight; })(document.querySelector('.msgs'))`);
    await sleep(400);
    const sent = (await called('quick:spot')).map(([chat, s]) => [chat, s && s.mid, s && s.at]);
    const up = sent.find(s => s[1]), last = sent.at(-1);
    check('spot: scrolled up, the first message in sight and its offset; at the newest, none',
      !!up && up[0] === 'c2' && up[1] === want[0] && up[2] === want[1] && last![1] === null, JSON.stringify({ sent, want }));
  },
  async long() { // Review Focus 5: very long titles and previews cut on one line
    const chats = fixture.quick.chats.map(c => (c.id === 'c4' ? { ...c, title: 'Д'.repeat(200), preview: 'П'.repeat(300) } : c));
    await load(undefined, { quick: { chats } });
    const [tall, short, cut] = await js(`(rows => [rows[3].offsetHeight, rows[4].offsetHeight, rows[3].querySelector('.n span').scrollWidth > rows[3].querySelector('.n span').clientWidth])([...document.querySelectorAll('.row')])`);
    check('long titles cut on one line', tall === short && cut, JSON.stringify({ tall, short, cut }));
  },
  async look() { // Teams' own look (src/quickView.ts keepLook): its rail as a picture at its width, its list's width, its styles; nothing else taken
    const rail = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="72" height="400"><rect width="72" height="400" fill="#0a0a0a"/></svg>')}`;
    await load(undefined, { quick: { look: { rail, width: 72, list: 300, vars: { '--bub': 'rgb(1, 2, 3)', '--msg-weight': '600', '--chat': 'red;} body{display:none', bad: 'x' } } } });
    const got = await js(`(q => ({ img: q('.rail img')?.getBoundingClientRect().width, rail: q('.rail').getBoundingClientRect().width, list: q('.list').getBoundingClientRect().width,
      bub: getComputedStyle(q('.m:not(.mine) .bub')).backgroundColor, weight: getComputedStyle(q('.bub')).fontWeight, chat: document.documentElement.style.getPropertyValue('--chat') }))(s => document.querySelector(s))`);
    await load();
    const plain = await js(`(q => ({ img: !!q('.rail img'), rail: q('.rail').getBoundingClientRect().width, list: q('.list').getBoundingClientRect().width }))(s => document.querySelector(s))`);
    // Teams' rail folded: no rail, the list from the left edge
    await load(undefined, { quick: { look: { rail: '', width: 0, list: 300, vars: {} } } });
    const folded = await js(`(q => ({ rail: q('.rail')?.getBoundingClientRect().width ?? 0, left: q('.list').getBoundingClientRect().left }))(s => document.querySelector(s))`);
    check('look: Teams\' rail picture and widths, its styles; an unsafe value dropped; none taken: an empty rail at 68 and the list at 320; the rail folded in Teams: none',
      got.img === 72 && got.rail === 72 && got.list === 300 && got.bub === 'rgb(1, 2, 3)' && got.weight === '600' && got.chat === ''
      && !plain.img && plain.rail === 68 && plain.list === 320 && folded.rail === 0 && folded.left === 0, JSON.stringify({ got, plain, folded }));
  },
  async teamsBubbles() { // Teams' bubbles read where they are painted: colour, padding as the text sits, corners, the width they wrap at
    await load();
    // off: how much narrower than Teams' page the user's long bubble is, at its max-width
    const got = await js(`(() => { document.open(); document.write(${lit(TEAMS)}); document.close(); const r = ${READ};
      return r && { ...r, off: Math.round(innerWidth - document.getElementById('message-5').getBoundingClientRect().width) }; })()`);
    const v = got?.vars ?? {}, want = { '--bub': 'rgb(41, 41, 41)', '--mine': 'rgb(43, 43, 64)', '--bub-pad': '8px 16px 8px', '--bub-radius': '6px', '--bub-max': '330px',
      // Teams' own rule for the user's bubbles (live log 2026-12-18: calc(100% - 140px)): as wide off the page as Teams' at any width
      '--mine-max': `calc(100vw - ${got?.off}px)` };
    // no max-width anywhere: none, never the widest text that wraps (2026-12-18 log: «wrap at 768» was a bubble of 740 px of text)
    const none = (await js(`(() => { document.open(); document.write(${lit(TEAMS.replace('max-width: 298px; ', '').replace('max-width: calc(100% - 140px); ', ''))}); document.close(); return ${READ}; })()`))?.vars ?? {};
    const fold = await js(`(() => { document.open(); document.write(${lit(TEAMS.replace('width: 68px', 'width: 0'))}); document.close(); const r = ${READ}; return r && [r.right - r.left, !!r.vars['--bub']]; })()`);
    check('Teams\' look is read with its left rail folded too', JSON.stringify(fold) === '[0,true]', JSON.stringify(fold));
    check('Teams\' bubbles: theirs and the user\'s colour where painted, the padding as the text sits, the corners, the width each wraps at by Teams\' rule; said for the log',
      Object.entries(want).every(([k, x]) => v[k] === x) && got.off > 140 && none['--bub-max'] === undefined && none['--mine-max'] === undefined
      && /rgb\(43, 43, 64\).*; wrap theirs 330px, mine calc\(100vw - \d+px\); 5 messages$/.test(got?.bubbles ?? '')
      // for the log: each box from a text up to its message, its width and max-width, for the bubble each width came from
      && /^theirs div#content max 298px 298 < div\.fui-ChatMessage__body 330 < div\.fui-ChatMessage\[chat-pane-message\] \d+; mine div#content \d+ < div#message\.fui-ChatMyMessage__body\[chat-pane-message\] max calc\(100% - 140px\) \d+$/.test(got?.widths ?? ''),
      JSON.stringify({ v, off: got?.off, none, bubbles: got?.bubbles, widths: got?.widths }));
  },
  async headPills() { // 2026-12-23, screenshot: Teams' header taken during a call had Soroka's own call pill in it, and the
    // strip drew its live pill over the picture's — the two texts one over the other
    await load();
    const bar = '<div data-tid="title-bar" style="height: 48px; background: #0a0a0a"></div>';
    const grp = '<div data-tid="title-bar" style="height: 48px; background: #0a0a0a"><span data-tb-group style="display: inline-block; width: 72px; height: 32px; background: #2b2b40"><button>▤</button></span></div>';
    const read = (html: string) => js(`(() => { document.open(); document.write(${lit(TEAMS.replace(bar, html))}); document.close(); return !!(${READ})?.head; })()`);
    const got = [await read(grp), await read(grp.replace('<span data-tb-group', '<button data-tb-call>Дзвінок триває · 1:00</button><span data-tb-group')),
      await read(grp.replace('<span data-tb-group', '<span data-tb-net>offline</span><span data-tb-group'))];
    check("Teams' header: taken with only Soroka's ▤ ⚙ in it, not with its call's or network's pill", got.join() === 'true,false,false', JSON.stringify(got));
  },
  async bubbles() { // 2026-12-18, recorded: Teams' bubbles have 6 px corners and wrap at their width; a quote is a framed box as
    // wide as its lines, its author dim and small, its words bold
    const long = { id: 'l1', at: 3_700_000, author: 'Іван Петренко', mine: false, text: 'Довге повідомлення '.repeat(12), images: 0, files: [], reactions: [] };
    const longMine = { ...long, id: 'l2', at: 3_760_000, mine: true };
    const msgs = { c2: [...fixture.quickMsgs.c2, long, longMine] };
    await load(undefined, { quick: { look: { vars: { '--bub-max': '330px', '--mine-max': 'calc(100vw - 700px)' } } }, quickMsgs: msgs });
    const got = await js(`(q => { const b = q('.m:not(.mine) .bub'), l = q('[data-mid="l1"] .bub'), qt = q('.q'), s = getComputedStyle(qt);
      return { radius: getComputedStyle(b).borderTopLeftRadius, wide: l.getBoundingClientRect().width, narrow: qt.getBoundingClientRect().width < qt.parentElement.getBoundingClientRect().width - 32 - 20,
        mine: Math.round(innerWidth - q('[data-mid="l2"] .bub').getBoundingClientRect().width),
        frame: s.borderTopWidth + ' ' + s.borderTopLeftRadius, who: getComputedStyle(qt.querySelector('b')).fontSize, words: getComputedStyle(qt.querySelector('span')).fontWeight }; })(s => document.querySelector(s))`);
    // none read off Teams: 80% of the messages' column (its padding 72 a side), as before
    await load(undefined, { quickMsgs: msgs });
    const plain = await js(`(q => ['l1', 'l2'].map(id => Math.round(100 * q('[data-mid="' + id + '"] .bub').getBoundingClientRect().width / (q('.msgs').clientWidth - 144))))(s => document.querySelector(s))`);
    check('bubbles: Teams\' corners, a long one wraps at Teams\' width, the user\'s by its own rule; none read: at 80%; a quote framed, as wide as its lines, its author small, its words bold',
      got.radius === '6px' && got.wide <= 330 && got.wide > 300 && got.mine === 700 && plain.every((p: number) => p >= 79 && p <= 80)
      && got.narrow && got.frame === '1px 4px' && got.who === '12px' && got.words === '600', JSON.stringify({ got, plain }));
  },
  async going() {
    await load();
    await emit('quick:going');
    await js('new Promise(r => setTimeout(r, 400))'); // its 250 ms out
    const [going, events, opacity, filter, canvas, page] = await js(`(() => { const h = getComputedStyle(document.documentElement);
      return [document.documentElement.classList.contains('going'), h.pointerEvents, h.opacity, h.filter,
        getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.body')).backgroundColor]; })()`);
    // 2026-12-18, recorded: body's background is the canvas', which no fade of <html> takes away — the view went into an empty window
    check('going: the page blurs out into what is under it, its background with it, and takes no clicks',
      going && events === 'none' && opacity === '0' && filter === 'blur(8px)' && canvas === 'rgba(0, 0, 0, 0)' && page !== canvas,
      JSON.stringify({ going, events, opacity, filter, canvas, page }));
  },
};
});
