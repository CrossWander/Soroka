// electron test/ui/drafts.mts [page.html]: the panel's «Replies» tab and its head against a stand-in of the app (lib.mts),
// the built page by default. Cards are the page's <article>s, found by their chat; everything else by its visible text.
import { run } from './lib.mts';
import fixture from './fixture.json' with { type: 'json' };

run('dist/ui/drafts/index.html', `!!document.querySelector('[role="tablist"]') && !!document.querySelector('article, p')`, ({ T, sleep, js, load, shown, click, called, emit, typeIn, key, check }) => {
// in the page: card n's element (by its chat's title, which every card has), and one of its parts
const card = (n: string) => `[...document.querySelectorAll('article')].find(a => a.textContent.includes(${JSON.stringify(fixture.drafts.find(d => d.n === n)!.title)}))`;
const field = (n: string) => `${card(n)}.querySelector('textarea')`;
const button = (n: string, text: string) => `[...${card(n)}.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)})`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const visible = (expr: string) => js(`(e => !!e && e.checkVisibility())(${expr})`);
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
// the picture on screen and loaded: a picture the page's CSP blocks is there, with no size
const loaded = (sel: string) => `(i => !!i && i.checkVisibility() && i.complete && i.naturalWidth > 0)(document.querySelector(${JSON.stringify(sel)}))`;
const set = (k: string, v: unknown) => js(`__stub.set(${JSON.stringify(k)}, ${JSON.stringify(v)})`);

return {
  async ask() {
    // an agent's question (MCP ask_colleague): nothing that answers the chat — only the question, Send, Reject, the chat, later
    const ask = { project: 'soroka', question: 'Коли реліз?', at: Date.now() };
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, ask, from: 'ai', kind: 'request', last: '', text: 'Олено, коли плануєте реліз 2.4? Мені треба знати, чи встигаю з міграцією, бо від цього залежить, що я візьму в цей спринт.', variants: ['а', 'б'] } : d));
    await load(undefined, { drafts });
    const part = (sel: string) => visible(`${card('1')}.querySelector(${JSON.stringify(sel)})`);
    const gone = [await part('.suggest'), await part('.react'), await part('.quote'), await part('.variants button'), await part('.quick button'),
      await visible(button('1', T('summary.handoff')))];
    const left = [await visible(button('1', T('drafts.send'))), await visible(button('1', T('drafts.reject'))), await visible(button('1', T('act.openChat'))), await part('select.later')];
    const text = await js(`${field('1')}.value`);
    const whole = await js(`(f => f.scrollHeight <= f.clientHeight + 2)(${field('1')})`); // the whole question in sight, not under a scroll
    check('ask: an agent\'s question shows the whole question, Send, Reject, the chat and later — no ✨, 😊, quote, variants, quick replies, ↗',
      gone.every(v => !v) && left.every(Boolean) && text.endsWith('в цей спринт.') && whole, JSON.stringify({ gone, left, text, whole }));
  },
  // The scan of 2026-12-30: the agent's own note stood in place of the chat's name, and a long text under the field's fold
  async goes() {
    const text = ['Так', ...Array.from({ length: 12 }, (_, i) => `рядок ${i}`), 'кінець'].join('\n'), agent = { kind: 'request', from: 'ai', project: 'soroka', last: '', text };
    const to = `Груповий чат: ${fixture.drafts.find(d => d.n === '1')!.title}`;
    await load(undefined, { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, ...agent, to, alike: 'Чатів із такою назвою 2', note: 'Марко Тест' } : d.n === '2' ? { ...d, ...agent, note: 'Марко Тест' } : d)) });
    const head = (n: string) => js(`${card(n)}.querySelector('.note span').textContent`), aside = (n: string) => js(`[...${card(n)}.querySelectorAll('.aside')].map(e => e.innerText)`);
    const got = [await head('1'), await aside('1'), await head('2'), await head('3')], said = T('agent.note', { note: 'Марко Тест' });
    const whole = await js(`(f => f.scrollHeight <= f.clientHeight + 2)(${field('1')})`);
    check('goes: an agent\'s card is headed by where it goes, its kind and which one; the agent\'s note apart, as its words; the whole text in sight; the user\'s own card as before',
      same(got, [to, ['Чатів із такою назвою 2', said], fixture.drafts.find(d => d.n === '2')!.title, fixture.drafts.find(d => d.n === '3')!.note]) && whole, JSON.stringify({ got, whole }));
  },
  async post() { // an agent's reply into a channel post's thread: no quote, 😊, ✨, variants, quick replies, ↗ — the post opens, Send, Reject
    const post = { kind: 'request', from: 'ai', project: 'soroka', post: '1766000000000', last: 'Олена Приклад: Каса 3 — Повернення не йде', text: 'Це очікувана поведінка', variants: ['а'] };
    await load(undefined, { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, ...post } : d)) });
    const part = (sel: string) => visible(`${card('1')}.querySelector(${JSON.stringify(sel)})`);
    const gone = [await part('.suggest'), await part('.react'), await part('.quote'), await part('.variants button'), await part('.quick button'),
      await visible(button('1', T('summary.handoff'))), await visible(button('1', T('drafts.allow')))];
    const left = [await visible(button('1', T('drafts.send'))), await visible(button('1', T('drafts.reject'))), await visible(button('1', T('act.openChat'))),
      await visible(`(b => b?.textContent === ${JSON.stringify(post.last)} && b)(${card('1')}.querySelector('blockquote'))`)];
    check('post: a reply into a post\'s thread shows whose post it answers, Send, Reject and the post — no quote, 😊, ✨, variants, quick replies, ↗, leave',
      gone.every(v => !v) && left.every(Boolean), JSON.stringify({ gone, left }));
  },
  // An answer Soroka prepared by itself (src/drafts.ts takeLines): what main says of the look, under the question and apart from the answer; with
  // no answer «↗ Agent» stands in place of «Send», till the user writes one
  async taken() {
    const took = ['Уже відповіли: <b>Марко Тест</b> (10:12)', 'Дивився: kasa/returns/price.ts:42 (master)'];
    const own = { kind: 'request', from: 'ai', project: 'Claude', note: '', post: '1766000000000', last: 'Олена Приклад: Чому 0 грн?', variants: undefined };
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, ...own, text: 'У чеку стара ціна', take: {}, took } : d.n === '2' ? { ...d, ...own, text: '', take: {}, took: [T('take.none')] } : d));
    await load(undefined, { drafts, fail: ['draft:agent'] });
    const main = (n: string) => js(`[...${card(n)}.querySelectorAll('.decide button')].filter(b => b.checkVisibility()).map(b => b.textContent)`);
    const said = (n: string) => js(`[...${card(n)}.querySelectorAll('.aside')].map(e => e.innerText)`);
    const hint = await js(`${field('2')}.placeholder`); // no ✨ on a post's card, and no word of it
    const under = await js(`(c => c.querySelector('blockquote').getBoundingClientRect().bottom <= c.querySelector('.aside').getBoundingClientRect().top)(${card('1')})`);
    const got = [await main('1'), await said('1'), await main('2'), await said('2'), await said('3')], sent = await js(`${field('1')}.value`);
    await js(`${button('2', T('card.agent'))}.click()`); await sleep(100);
    const asked = await called('draft:agent'), err = await js(`${card('2')}.querySelector('.err').textContent`); await sleep(800);
    const again = await js(`!${button('2', T('card.agent'))}.disabled`); // it did not go: the user can press once more
    await js(`(f => { f.value = 'Дивлюсь'; f.dispatchEvent(new Event('input')); })(${field('2')})`); await sleep(50);
    const wrote = await main('2');
    const no = T('drafts.reject'), send = T('drafts.send'), agent = T('card.agent');
    check('taken: what Soroka looked at stands under the question as text, none on other cards; no answer: «↗ Agent» in place of «Send», which comes back once the user writes one',
      same(got, [[no, send], took, [no, agent], [T('take.none')], []]) && under && !!hint && !hint.includes('✨') && sent === 'У чеку стара ціна' && same(asked, [['2', 'q']]) && !!err && again && same(wrote, [no, send]),
      JSON.stringify({ got, under, hint, sent, asked, err, again, wrote }));
  },
  // Where Soroka writes by itself (src/takes.ts), the panel does not say that nothing goes without «Send»
  async hint() {
    const said = () => js(`document.querySelector('p.hint').textContent`);
    await load();
    const plain = await said();
    await load(undefined, { status: { itself: true } });
    check('hint: nothing goes without «Send», but where the user let Soroka write by itself', same([plain, await said()], [T('drafts.hint'), T('drafts.hintItself')]), plain);
  },
  // an agent's reply with a quote (src/quotes.ts): over the field, as Teams' own box shows it; ✕ sends without it, the checkbox brings it back
  async quoted() {
    const quote = { id: '1766000000000', from: '8:orgid:1', who: 'Олена Приклад', text: '<b>Коли</b> реліз?' };
    const agent = { kind: 'request', from: 'ai', project: 'soroka', last: '', text: 'О третій', quote };
    const open = () => load(undefined, { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, ...agent } : d)) });
    const send = async () => { await js(`${button('1', T('drafts.send'))}.click()`); await sleep(100); return (await called('draft:send')).at(-1)?.[2]; };
    await open();
    const part = (n: string, sel: string) => `${card(n)}.querySelector(${JSON.stringify(sel)})`;
    const see = async (n: string) => [await visible(part(n, '.quoted')), await visible(part(n, '.quote'))];
    const at = await js(`(q => [q.innerText, q.getBoundingClientRect().bottom <= ${field('1')}.getBoundingClientRect().top])(${part('1', '.quoted')})`), first = [await see('1'), await see('2')];
    await js(`${part('1', '.quoted button')}.click()`); await sleep(50);
    const off = await see('1');
    await js(`${part('1', '.quote input')}.click()`); await sleep(50);
    const back = await see('1'), sent = [await send()];
    await open(); await js(`${part('1', '.quoted button')}.click()`); await sleep(50);
    sent.push(await send());
    check('quoted: whose message, when and its words over the field, as text; ✕ sends without it, the checkbox brings it back; other cards have the checkbox alone',
      ['Олена Приклад', '2025', '<b>Коли</b> реліз?'].every(s => at[0].includes(s)) && at[1] && same(first, [[true, false], [false, true]]) && same(off, [false, true]) && same(back, [true, false]) && same(sent, [true, false]),
      JSON.stringify({ at, first, off, back, sent }));
  },
  async copied() { // Ctrl+C, Ctrl+X or the menu in the field: the part picked goes to the app, which puts it with its table built (sendDirect.forClipboard)
    const text = 'Видано:\n\n| Час | Сума |\n|---|---|\n| 14:58 | 1 500 |';
    await load(undefined, { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, text } : d)) });
    // a made-up event: the clipboard of the computer is not touched
    const go = (type: string, from: number, to: number) => js(`(f => { f.focus(); f.setSelectionRange(${from}, ${to}); return !f.dispatchEvent(new ClipboardEvent('${type}', { bubbles: true, cancelable: true })); })(${field('1')})`);
    const took = [await go('copy', 0, text.length), await go('copy', 0, 6), await go('copy', 3, 3)], still = await js(`${field('1')}.value`);
    const cut = await go('cut', 0, 9); await sleep(700);
    const left = await js(`${field('1')}.value`), kept = (await called('draft:keep')).at(-1), sent = await called('draft:copy');
    check('copied: the part picked goes to the app to be put with its table; nothing picked is left alone; a cut takes it out of the field too',
      same(took, [true, true, false]) && still === text && cut && same(sent, [[text], ['Видано'], ['Видано:\n\n']]) && left === text.slice(9) && same(kept, ['1', text.slice(9)]), JSON.stringify({ took, cut, left, kept, sent }));
  },
  async later() { // what was written after the agent got the chat (src/later.ts): on its card above the reply, as text; a thread's says so
    const later = [{ who: 'Іван', text: '<b>Вже</b> не треба', at: 1 }, { who: 'Я', text: 'Ок', at: 2, mine: true }];
    const agent = { kind: 'request', from: 'ai', project: 'soroka', last: '', text: 'Так', since: 0, later };
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, ...agent, error: T('drafts.laterNew') } : d.n === '2' ? { ...d, ...agent, post: '1766000000000' } : d.n === '3' ? { ...d, error: 'x' } : d));
    await load(undefined, { drafts });
    // a held send is a look, not a failure: its line under the field in the strip's amber; another error stays an error
    const warn = (n: string) => js(`${card(n)}.querySelector('.err').classList.contains('warn')`);
    const tones = [await warn('1'), await warn('3')];
    const strip = (n: string) => js(`(e => e && e.checkVisibility() ? e.innerText : '')(${card(n)}.querySelector('.newer'))`);
    const [one, two, three] = [await strip('1'), await strip('2'), await strip('3')];
    check('later: an agent\'s card shows what was written after the agent got its chat or thread, the user\'s own as «you», text not markup; none on other cards',
      one.includes(T('drafts.laterChat')) && one.includes('Іван') && one.includes('<b>Вже</b> не треба') && one.includes(T('nest.you')) && !one.includes('Я:')
      && two.includes(T('drafts.laterThread')) && !three && tones[0] && !tones[1], JSON.stringify({ one, two, three, tones }));
  },
  async allow() { // an agent's card in a one-on-one: «Send and allow until the end of the day»; none on a group's or the user's own
    const agent = { kind: 'request', from: 'ai', project: 'soroka', agent: 'c:\\soroka', text: 'Так, о 15:00' };
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, ...agent, direct: true } : d.n === '2' ? { ...d, ...agent, direct: false } : d.n === '3' ? { ...d, ...agent, direct: true, agent: undefined } : d));
    await load(undefined, { drafts });
    const seen = [await visible(button('1', T('drafts.allow'))), await visible(button('2', T('drafts.allow'))), await visible(button('3', T('drafts.allow')))];
    await js(`${button('1', T('drafts.allow'))}.click()`);
    await sleep(100);
    const [sent] = (await called('draft:send')).slice(-1);
    check('allow: an agent\'s one-on-one card sends with leave for today; a group\'s card, and an agent known by its name alone, have no such button',
      JSON.stringify(seen) === JSON.stringify([true, false, false]) && sent?.[0] === '1' && sent?.[3] === true, JSON.stringify({ seen, sent }));
  },
  async files() { // what an agent's reply takes along (src/agentFiles.ts): each file's name, size and whole path, as text; no leave for the day, no quote
    const files = [{ path: 'C:\\Звіти\\<b>каса</b>\\каса-300-2026-12-27.log', size: 12_800, at: 1 }, { path: 'C:\\Звіти\\чеки.xlsx', size: 3_250_000, at: 1 }];
    const agent = { kind: 'request', from: 'ai', project: 'soroka', direct: true, last: '', text: '', files };
    await load(undefined, { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, ...agent } : d)) });
    const list = (n: string) => js(`(e => e && e.checkVisibility() ? [...e.children].map(l => l.innerText) : [])(${card(n)}.querySelector('.files'))`);
    const [one, two] = [await list('1'), await list('2')], size = (v: number, unit: string) => new Intl.NumberFormat('uk-UA', { style: 'unit', unit, maximumFractionDigits: 1 }).format(v);
    const wide = await js(`(e => e.scrollWidth <= e.clientWidth)(${card('1')}.querySelector('.files'))`), leave = await visible(button('1', T('drafts.allow')));
    const quotes = [await visible(`${card('1')}.querySelector('.quote')`), await visible(`${card('2')}.querySelector('.quote')`)];
    await js(`${button('1', T('drafts.send'))}.click()`);
    await sleep(100);
    const [sent] = (await called('draft:send')).slice(-1);
    check('files: an agent\'s card lists each file with its size and whole path, sends with no text, and gives no leave for the day and no quote; none on other cards',
      one.length === 2 && one[0].includes('каса-300-2026-12-27.log') && one[0].includes(files[0].path) && one[0].includes(size(12.5, 'kilobyte')) && one[1].includes(size(3.1, 'megabyte'))
      && !two.length && wide && !leave && JSON.stringify(quotes) === '[false,true]' && sent?.[0] === '1' && sent?.[1] === '' && !sent?.[3] && JSON.stringify(sent?.[4]) === JSON.stringify(files), JSON.stringify({ one, two, wide, leave, quotes, sent }));
  },
  async sendAgain() { // a card that has just said why it did not send (a file changed, say): neither a double click nor a held Enter answers it
    await load(undefined, { fail: ['draft:send'] });
    await typeIn('article textarea', 'Дякую, гляну');
    const click = () => js(`${button('1', T('drafts.send'))}.click()`), count = async () => (await called('draft:send')).length;
    await click(); await sleep(150); await click();
    await js(`${card('1')}.querySelector('textarea').focus()`);
    const twice = await count(), said = await js(`${card('1')}.querySelector('.err').innerText`);
    await sleep(800); await key('Enter', ['isautorepeat']); await sleep(100);
    const heldOn = await count();
    await click(); await sleep(100);
    check('sendAgain: after a failure a second press at once, or a held Enter, sends nothing; a press a moment later does', twice === 1 && !!said && heldOn === 1 && await count() === 2, JSON.stringify({ twice, said, heldOn, end: await count() }));
  },
  async sending() { // a card going out (drafts:get says it): the overlay on the whole of it, nothing on it to press or type in; the others stay live
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, variants: Array.from({ length: 120 }, (_, i) => `Варіант ${i}`) } : d)); // several panels tall
    await load(undefined, { drafts });
    await js(`${field('1')}.focus()`);
    await set('drafts', drafts.map(d => (d.n === '1' ? { ...d, sending: true } : d)));
    await emit('drafts', undefined);
    await sleep(150);
    const over = (n: string) => js(`${card(n)}.querySelector('.sending')?.innerText ?? ''`);
    const at = (expr: string) => js(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.sending'); })(${expr})`);
    const tall = await js(`${card('1')}.offsetHeight > document.getElementById('list').clientHeight`), said = [await over('1'), await over('2')], covered = [await at(button('1', T('drafts.send'))), await at(button('1', T('drafts.reject'))), await at(`${card('1')}.querySelector('select')`), await at(field('1'))];
    const lost = await js(`document.activeElement === document.body`);
    await js(`${field('1')}.focus()`);
    const taken = await js(`document.activeElement === ${field('1')}`), free = await at(field('2'));
    const inSight = []; // the words are in the panel wherever the tall card is scrolled to
    for (const block of ['start', 'end']) inSight.push(await js(`(c => { c.scrollIntoView({ block: '${block}' }); const b = c.querySelector('.sending b').getBoundingClientRect(), l = document.getElementById('list').getBoundingClientRect(); return b.top >= l.top && b.bottom <= l.bottom; })(${card('1')})`));
    await set('drafts', drafts.map(d => (d.n === '1' ? { ...d, error: 'мережа' } : d))); // it failed: the card is the user's again, the field has the keyboard back
    await emit('drafts', undefined);
    await sleep(150);
    const after = [await over('1'), await js(`document.activeElement === ${field('1')}`), await js(`${card('1')}.querySelector('.err').innerText`)];
    check('sending: a card going out is covered whole and takes no click or key, its words always in sight; failed, it is free again with the field focused; the others are not touched',
      JSON.stringify(said) === JSON.stringify([T('card.sending'), '']) && tall && covered.every(Boolean) && lost && !taken && !free && inSight.every(Boolean)
      && JSON.stringify(after) === JSON.stringify(['', true, 'мережа']), JSON.stringify({ tall, said, covered, lost, taken, free, inSight, after }));
  },
  async led() { // a toast's click leads to its card (drafts:get marks it once): in view and lit for a moment, one folded under «AI marks» too
    const variants = Array.from({ length: 60 }, (_, i) => `Варіант ${i}`);
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, variants } : d));
    await load(undefined, { drafts });
    const at = (n: string) => js(`(r => { const l = document.getElementById('list').getBoundingClientRect(); return r.height > 0 && r.top >= l.top && r.top < l.bottom - 60; })(${card(n)}.getBoundingClientRect())`);
    const lit = () => js(`[...document.querySelectorAll('article.here')].length`);
    const before = [await at('4'), await lit()];
    await set('drafts', drafts.map(d => (d.n === '4' ? { ...d, here: true } : d)));
    await emit('drafts'); await sleep(200);
    const there = [await at('4'), await lit()];
    await set('drafts', drafts); await emit('drafts'); await sleep(200); // the next refresh does not put it out
    const still = await lit();
    await sleep(2000);
    const after = await lit();
    await set('drafts', drafts.map(d => (d.n === '2' ? { ...d, busy: false, triage: { answer: false }, here: true } : d)));
    await emit('drafts'); await sleep(200);
    check('led: the card a toast led to is in view and lit for two seconds, one folded under «AI marks» unfolded', same(before, [false, 0]) && same(there, [true, 1]) && still === 1 && after === 0 && await at('2'),
      JSON.stringify({ before, there, still, after }));
  },
  async sendTyped() { // what was typed a moment ago reaches the app before the send: its refresh put a text the user had just removed back into the field
    await load();
    await typeIn('article textarea', 'Дякую, гляну');
    await js(`${field('1')}.focus()`);
    await key('Enter');
    await sleep(700);
    const kept = await called('draft:keep'), order = (await js(`__stub.calls().map(c => c[0]).filter(c => c === 'draft:keep' || c === 'draft:send').join()`));
    check('sendTyped: the text typed last is kept in the app, then sent, and not kept again', kept.at(-1)?.join() === '1,Дякую, гляну' && /^(draft:keep,)+draft:send$/.test(order), JSON.stringify({ kept, order }));
    await load();
    await typeIn('article textarea', 'Д'); // at the first key: an answer about to go by itself (src/takes.ts) is the user's from then
    await sleep(50);
    check('sendTyped: the first key is told at once', (await called('draft:keep')).at(-1)?.join() === '1,Д', JSON.stringify(await called('draft:keep')));
  },
  async marked() {
    const mark = { triage: { day: 'Fri Dec 04 2026', answer: false } };
    const drafts = fixture.drafts.map(d => (d.n === '1' ? { ...d, ...mark } : d.n === '2' ? { ...d, ...mark, text: 'Гляну ввечері', kept: true } : d));
    await load(undefined, { drafts });
    // the cards in sight, in order, and the marked ones' line (2026-12-17: «сворачивай помеченные внизу списка»)
    const order = () => js(`[...document.querySelectorAll('#list > article, #list > p.group')].filter(e => e.checkVisibility()).map(e => e.tagName === 'P' ? e.textContent.trim() : e.querySelector('.note span').textContent)`);
    const low = (d: { n: string }) => d.n === '1' || d.n === '2', rest = fixture.drafts.filter(d => !low(d)).map(d => d.note);
    const folded = await order();
    await js(`document.querySelector('#marked button').click()`);
    await sleep(100);
    const open = await order();
    const want = [[...rest, `${T('card.noAnswer')} · 2 ▸`], [...rest, `${T('card.noAnswer')} · 2 ▾`, ...fixture.drafts.filter(low).map(d => d.note)]];
    check('marked: the cards marked «No answer needed» folded at the bottom under their line with their count, shown on its click; one holding the user\'s own text stays there too',
      JSON.stringify([folded, open]) === JSON.stringify(want), JSON.stringify([folded, open]));
  },
  async head() {
    await load();
    const tabs = await js(`[...document.querySelectorAll('[role="tab"]')].map(b => [b.firstChild.textContent.trim(), b.getAttribute('aria-selected')])`);
    await click(T('summary.tab'));
    await click(T('drafts.head'));
    await js(`document.querySelector('[aria-label="${T('drafts.hide')}"]').click()`);
    await sleep(100);
    const ok = JSON.stringify(tabs) === JSON.stringify([[T('drafts.head'), 'true'], [T('summary.tab'), 'false']]);
    check('head: two tabs, this one selected; the other asks for its page, this one nothing; ✕ closes', ok
      && JSON.stringify(await called('panel:tab')) === '[["summary"]]' && (await called('panel:close')).length === 1, JSON.stringify(tabs));
  },
  async badge() {
    const read = () => js(`(b => b && [b.textContent, b.checkVisibility()])(document.querySelector('[role="tab"] span'))`);
    await load();
    const three = await read();
    await load(undefined, { badge: { red: 12, dot: false } });
    const many = await read();
    await load(undefined, { badge: { red: 0, dot: true } });
    const dot = await read();
    await load(undefined, { badge: { red: 0, dot: false } });
    const none = await read();
    check('badge: the count, 9+ past nine, a dot for a result, nothing', JSON.stringify([three, many, dot, none]) === '[["3",true],["9+",true],["",true],["",false]]',
      JSON.stringify([three, many, dot, none]));
  },
  async empty() {
    await load(undefined, { drafts: [] }, { magpie: PIC });
    const none = [await shown(T('drafts.empty')), await shown(T('teams.pickTitle')), await js(loaded('img.magpie'))];
    await load(undefined, undefined, { magpie: PIC });
    const cards = [await shown(T('drafts.empty')), await js(loaded('img.magpie')), await js(`document.querySelectorAll('article').length`)];
    check('empty: no cards — the magpie on watch over the old text; cards hide it', JSON.stringify([none, cards]) === '[[true,true,true],[false,false,4]]',
      JSON.stringify([none, cards]));
  },
  async variant() {
    await load();
    const v = fixture.drafts[0].variants![1];
    await js(`[...${card('1')}.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(v)}).click()`);
    check('variant: a click puts it in the field', (await js(`${field('1')}.value`)) === v);
  },
  async enterSends() {
    await load();
    await typeIn('article textarea', 'Дякую, гляну');
    await key('Enter', ['shift']);
    const none = (await called('draft:send')).length;
    await key('Enter');
    await sleep(200);
    const sent = JSON.stringify(await called('draft:send')); // a key event alone types nothing: no new line from Shift+Enter
    check('enterSends: Enter sends (with the quote box), Shift+Enter does not', none === 0 && sent === JSON.stringify([['1', 'Дякую, гляну', false, false, null]]), sent); // the last two: no leave for an agent, no files
  },
  async keepTyped() {
    await load();
    await typeIn('article textarea', 'мій текст');
    const next = structuredClone(fixture.drafts);
    next[0].variants = ['Новий варіант'];
    next[2].text = 'Новий текст застосунку';
    await set('drafts', next);
    await emit('drafts');
    await sleep(300);
    const [mine, apps] = [await js(`${field('1')}.value`), await js(`${field('3')}.value`)];
    check('keepTyped: a refresh keeps what the user typed; the app\'s own text follows the app', mine === 'мій текст' && apps === 'Новий текст застосунку', `${mine} | ${apps}`);
  },
  async snoozeRejectOpen() {
    await load();
    await js(`(s => { s.value = '60'; s.dispatchEvent(new Event('change')); })(${card('1')}.querySelector('select'))`);
    await js(`${button('1', T('drafts.reject'))}.click()`);
    await js(`${button('1', T('act.openChat'))}.click()`);
    await js(`${button('1', T('summary.handoff'))}.click()`);
    await js(`${button('1', '😊')}.click()`);
    await sleep(200);
    const got = [await called('draft:snooze'), await called('draft:reject'), await called('draft:open'), await called('draft:handoff'), await called('react:open')];
    check('snoozeRejectOpen: later, dismiss, open in Teams, open in AI chat, reaction', JSON.stringify(got) === '[[["1",60]],[["1"]],[["1"]],[["1"]],[["1"]]]', JSON.stringify(got));
  },
  async suggestHint() {
    await load();
    await typeIn('article textarea', 'коротко');
    await js(`${button('1', T('drafts.more'))}.click()`);
    await sleep(100);
    check('suggestHint: typed text goes to the AI as what the reply must say, and leaves the field',
      JSON.stringify(await called('draft:suggest')) === '[["1","коротко"]]' && (await js(`${field('1')}.value`)) === '', JSON.stringify(await called('draft:suggest')));
  },
  async busyAndKinds() {
    await load();
    const busy = [await visible(`${card('2')}.querySelector('.spin')`), await js(`${button('2', T('drafts.suggest'))}.disabled`)];
    const improve = [await visible(`${card('3')}.querySelector('select')`), await visible(button('3', '😊'))];
    const nudge = await js(`${card('4')}.textContent.includes(${JSON.stringify(fixture.drafts[3].error)})`);
    check('busyAndKinds: busy shows the spinner and holds ✨; «improve» has no snooze or reaction; an error shows', busy.every(Boolean) && !improve.some(Boolean) && nudge,
      JSON.stringify({ busy, improve, nudge }));
  },
  async jira() {
    await load();
    const k = `DEMO-12 · ${fixture.jiraIssue.status} · ${fixture.jiraIssue.summary} ↗`;
    const on = await visible(button('1', k));
    await load(undefined, { settings: { jiraUrl: '' } });
    check('jira: an issue key in a card is a button with its name and status, only with a Jira address', on && !(await js(`[...${card('1')}.querySelectorAll('button')].some(b => b.textContent.includes('DEMO-12'))`)));
  },
  async aiOffAndQuick() {
    await load(undefined, { status: { aiOff: true, quick: ['Дякую!'] } });
    const off = [await visible(button('1', T('drafts.more'))), await visible(button('1', T('summary.handoff')))];
    await js(`${button('1', 'Дякую!')}.click()`);
    check('aiOffAndQuick: «Do not use AI» hides ✨ and AI chat; a quick reply fills the field; none on «improve»',
      !off.some(Boolean) && (await js(`${field('1')}.value`)) === 'Дякую!' && !(await js(`!!${button('3', 'Дякую!')}`)), JSON.stringify(off));
  },
  async framed() {
    await load();
    await emit('frame', { top: 48, right: 138 });
    await sleep(100);
    const [framed, drag, tab] = await js(`[document.documentElement.classList.contains('framed'), getComputedStyle(document.querySelector('[role="tablist"]')).appRegion,
      getComputedStyle(document.querySelector('[role="tab"]')).appRegion]`);
    check('framed: at the window\'s top the head moves the window, its buttons click', framed && drag === 'drag' && tab === 'no-drag', `${framed} ${drag} ${tab}`);
  },
};
});
