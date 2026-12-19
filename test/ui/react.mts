// electron test/ui/react.mts [page.html]: the reactions window against a stand-in of the app (lib.mts), the built page by
// default. Reactions are the buttons of class `emoji`, found by their title: Teams' label in Russian, otherwise the id's
// words. Teams' pictures cannot load here (the harness has no network): the glyphs stand in, on the old page and the new.
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { run } from './lib.mts';

// Teams' reactions as the page has them, [category, Teams tab, [[id, glyph, label (ru)], ...]], from its data file
const src = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'web', 'react', 'reactions.ts'), 'utf8');
const REACTIONS: [category: string, tab: number, items: [id: string, glyph: string, ru: string][]][] = vm.runInNewContext(`(${src.slice(src.indexOf('= [') + 2).replace(/;\s*$/, '')})`);
const byId = new Map<string, { id: string; glyph: string; ru: string; tab: number }>(); // the first of an id is the one the page knows (its tab)
for (const [, tab, items] of REACTIONS) for (const [id, glyph, ru] of items) if (!byId.has(id)) byId.set(id, { id, glyph, ru, tab });
const label = (id: string) => id.replace(/^[0-9a-f]+(_[0-9a-f]+)*_/, '').replace(/[-_]+/g, ' ');
const hits = (q: string) => [...byId.values()].filter(r => r.ru.toLowerCase().includes(q) || r.id.includes(q.replace(/\s+/g, ''))).slice(0, 300);
const QUICK = ['yes', 'heart', 'laugh', 'surprised', 'sad', 'angry']; // Teams' six
const answers = { 'react:get': { title: 'Олена Приклад', recent: ['party', 'clap', 'yes', 'gone_from_teams', 'heart'] } };
const CDN = 'https://teams.public.onecdn.static.microsoft/evergreen-assets/personal-expressions/v2/assets/emoticons';
const category = (cat: string) => REACTIONS.findIndex(c => c[0] === cat);

run('dist/ui/react/index.html', `!!document.querySelector('#grid .emoji')`, ({ T, sleep, js, load, typeIn, key, called, check }) => {
const open = (over = {}) => load(undefined, { answers, ...over });
const titles = (area: string) => js(`[...document.querySelectorAll('${area} .emoji')].map(b => b.title)`);
const on = () => js(`[...document.querySelectorAll('#tabs button')].flatMap((b, i) => b.classList.contains('on') ? [i] : [])`);
const tab = (cat: string) => `document.querySelectorAll('#tabs button')[${category(cat)}]`;
const emoji = (area: string, k: number) => `document.querySelectorAll('${area} .emoji')[${k}]`;
const n = () => js(`new URLSearchParams(location.search).get('n')`);
const status = () => js(`(s => [s.textContent, s.classList.contains('error')])(document.querySelector('#status'))`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

return {
  async title() {
    await open();
    const got = await js(`[document.querySelector('.bar span').textContent, document.title, document.querySelector('.close').title, document.querySelector('#search').placeholder,
      document.activeElement === document.querySelector('#search')]`);
    const want = [T('react.title', { title: 'Олена Приклад' }), T('react.window'), T('toast.close'), T('react.search'), true];
    check('title: the chat in the head, the window and its ✕ named, the search placeholder, the field focused', same(got, want) && same(await called('react:get'), [[await n()]]), JSON.stringify(got));
  },
  async quick() {
    await open();
    const few = await titles('#quick');
    const people = REACTIONS[category('people')][2].slice(0, 20).map(i => i[0]);
    await open({ answers: { 'react:get': { title: 'x', recent: people } } });
    const many = await titles('#quick');
    check('quick: Teams\' six, then the recent ones once each without those Teams no longer has, at most 18',
      same(few, [...QUICK, 'party', 'clap'].map(label)) && same(many, [...QUICK, ...people.slice(0, 12)].map(label)), JSON.stringify([few, many.length]));
  },
  async category() {
    await open();
    const bad = [];
    const first = [await titles('#grid'), await on()];
    if (!same(first, [REACTIONS[0][2].map(i => label(i[0])), [0]])) bad.push('first');
    for (const [cat, , items] of REACTIONS) {
      await js(`${tab(cat)}.click()`);
      await sleep(50);
      if (!same([await titles('#grid'), await on()], [items.map(i => label(i[0])), [category(cat)]])) bad.push(cat);
    }
    check('category: its button shows its set and is the one marked; the first one is open at the start', !bad.length, bad.join());
  },
  async scroll() {
    await open();
    await js(`(g => { g.style.flex = 'none'; g.style.height = '200px'; })(document.querySelector('#grid'))`); // so that it scrolls
    await js(`${tab('people')}.click()`);
    await sleep(50);
    await js(`document.querySelector('#grid').scrollTop = 300`);
    const scrolled = await js(`document.querySelector('#grid').scrollTop`);
    await js(`${tab('objects')}.click()`);
    await sleep(50);
    const top = await js(`document.querySelector('#grid').scrollTop`);
    check('scroll: another category opens from its top', scrolled > 0 && top === 0, `${scrolled} ${top}`);
  },
  async search() {
    await open();
    const bad = [];
    const find = async (text: string) => { await typeIn('#search', text); await sleep(150); return titles('#grid'); };
    for (const [text, q] of [['СЕРДЕЧК', 'сердечк'], ['heart', 'heart'], ['  Party ', 'party'], ['Big Eyes', 'big eyes'], ['a', 'a']]) { // Teams' label in any case, the id (its words run together), trimmed
      const got = await find(text);
      if (!same(got, hits(q).map(r => label(r.id))) || !got.length) bad.push(`${text}: ${got.length} of ${hits(q).length}`);
    }
    const limit = hits('a').length, marked = await on(); // the last search still shows: no category marked
    const none = [await find('серце'), (await status())[0]]; // nothing found: said so
    const cleared = await find('   ');
    check('search: by Teams\' label in any case and by id, trimmed, at most 300, no category marked; nothing found says so; blank brings the first category back',
      !bad.length && limit === 300 && !marked.length && same(none, [[], T('set.notFound')]) && same(cleared, REACTIONS[0][2].map(i => label(i[0]))) && same(await on(), [0]) && (await status())[0] === '',
      `${bad} ${limit} ${marked} ${JSON.stringify(none)}`);
  },
  async searchThenCategory() {
    await open();
    await typeIn('#search', 'heart');
    await js(`${tab('animals')}.click()`);
    await sleep(100);
    const got = [await js(`document.querySelector('#search').value`), await titles('#grid'), await on()];
    check('searchThenCategory: a category button clears the search and shows its set', same(got, ['', REACTIONS[category('animals')][2].map(i => label(i[0])), [category('animals')]]), JSON.stringify(got[0]));
  },
  async pictures() { // the address of Teams' own picture, as each button is made
    await open();
    await js(`window.__srcs = new Map(); new MutationObserver(rs => rs.forEach(r => r.addedNodes.forEach(b => __srcs.set(b, b.querySelector?.('img')?.src)))).observe(document.querySelector('#grid'), { childList: true })`); // by button: the page may make them in any order
    await js(`${tab('gestures')}.click()`);
    await sleep(100);
    check('pictures: each reaction asks for Teams\' picture of its id', same(await js(`[...document.querySelectorAll('#grid .emoji')].map(b => __srcs.get(b))`), REACTIONS[category('gestures')][2].map(i => `${CDN}/${i[0]}/default/30_f.png`)));
  },
  async pick() {
    await open();
    const nn = await n();
    const click = async (expr: string) => { await js(`${expr}.click()`); await sleep(150); };
    await click(emoji('#grid', 0));
    await click(tab('objects'));
    await click(emoji('#grid', 3));
    await click(emoji('#quick', 0));
    await typeIn('#search', 'сердечк');
    await sleep(100);
    await click(emoji('#grid', 1));
    const [smile, thing, found] = [REACTIONS[0][2][0][0], REACTIONS[category('objects')][2][3][0], hits('сердечк')[1].id];
    const want = [[nn, smile, 1], [nn, thing, REACTIONS[category('objects')][1]], [nn, 'yes', byId.get('yes')!.tab], [nn, found, byId.get(found)!.tab]];
    check('pick: a click sends the chat, the reaction and its Teams tab, from a category, the quick row and a search', same(await called('react:pick'), want), JSON.stringify(await called('react:pick')));
  },
  async busy() {
    await open({ slow: { 'react:pick': 700 } });
    await js(`${emoji('#grid', 0)}.click()`);
    await js(`${emoji('#grid', 1)}.click()`);
    await js(`${emoji('#quick', 2)}.click()`); // while the first is at Teams
    await sleep(200);
    const during = [(await called('react:pick')).length, await status(), await js(`document.body.style.cursor`)];
    await sleep(800);
    const after = await js(`document.body.style.cursor`);
    await js(`${emoji('#grid', 1)}.click()`);
    await sleep(100);
    check('busy: a second click while one is at Teams does nothing and the cursor waits; after it, picking works again',
      same(during, [1, [T('react.busy'), false], 'progress']) && after === '' && (await called('react:pick')).length === 2, JSON.stringify([during, after]));
  },
  async failure() {
    await open({ fail: ['react:pick'] });
    await js(`${emoji('#grid', 0)}.click()`);
    await sleep(30);
    const early = await status(); // while it waits for Teams (the stand-in fails after 100 ms)
    await sleep(400);
    const failed = [await status(), await js(`document.body.style.cursor`)];
    await js(`${emoji('#grid', 0)}.click()`);
    await sleep(30);
    const retry = await status();
    await sleep(300);
    await js(`__stub.set('fail', [])`);
    await js(`${emoji('#grid', 0)}.click()`);
    await sleep(300);
    const done = await status();
    check('failure: the error shows in red, picking works again and clears it', same(early, [T('react.busy'), false]) && same(failed, [['stub: failed', true], ''])
      && same(retry, [T('react.busy'), false]) && same(done, [T('react.busy'), false]) && (await called('react:pick')).length === 3, JSON.stringify([early, failed, retry, done]));
  },
  async close() {
    await open();
    await js(`window.__closed = []; window.close = () => __closed.push(1); 0`); // the window itself is the harness's
    await js(`document.querySelector('.close').click()`);
    const byButton = await js('__closed.length');
    await key('Escape');
    const byKey = await js('__closed.length');
    await key('A');
    check('close: ✕ and Escape close the window, other keys do not', byButton === 1 && byKey === 2 && (await js('__closed.length')) === 2, `${byButton} ${byKey}`);
  },
  async offline() { // no network: Teams' pictures fail, the font's glyph takes their place
    await open();
    const seen = `[...document.querySelectorAll('.emoji, #tabs button')].filter(b => b.getBoundingClientRect().top < innerHeight)`;
    for (let i = 0; i < 30 && (await js(`${seen}.some(b => b.querySelector('img'))`)); i++) await sleep(100);
    const left = await js(`${seen}.filter(b => b.querySelector('img')).length`);
    const quick = await js(`[...document.querySelectorAll('#quick .emoji')].map(b => b.textContent)`);
    const tabs = await js(`[...document.querySelectorAll('#tabs button')].map(b => b.textContent)`);
    const grid = await js(`${seen}.filter(b => b.closest('#grid')).map(b => b.textContent)`);
    check('offline: the glyph stands in for Teams\' picture on the quick row, the categories and the grid',
      left === 0 && same(quick, [...QUICK, 'party', 'clap'].map(id => byId.get(id)!.glyph)) && same(tabs, REACTIONS.map(c => c[2][0][1]))
      && grid.length > 50 && same(grid, REACTIONS[0][2].map(i => i[1]).slice(0, grid.length)), JSON.stringify({ left, quick, tabs, grid: grid.length }));
  },
  async text() { // Teams' texts are text
    const markup = '<img src=x onerror="window.__pwned = 1">';
    await open({ answers: { 'react:get': { title: markup, recent: [markup] } } });
    await typeIn('#search', markup);
    await sleep(150);
    const got = await js(`[document.querySelector('.bar span').textContent, document.querySelector('.bar img') === null, document.querySelectorAll('#quick .emoji').length, typeof window.__pwned,
      document.querySelectorAll('#grid .emoji').length]`);
    check('text: the chat\'s name and an unknown reaction id with markup stay text', same(got, [T('react.title', { title: markup }), true, 6, 'undefined', 0]), JSON.stringify(got));
  },
};
});
