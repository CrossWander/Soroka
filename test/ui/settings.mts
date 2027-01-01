// npm run test:ui (electron test/ui/settings.mts [page.html]): the settings page's behaviour against a stand-in of the app
// (lib.mts), the built page by default. Fields by [name], everything else by its visible text.
import { lit, run } from './lib.mts';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

run('dist/ui/settings/index.html', `document.documentElement.classList.contains('ready')`, ({ T, sleep, js, load, shown, calls, key, check, typeIn, size }) => {
const sets = async () => (await calls()).filter(c => c[0] === 'settings:set').map(c => c[1]);
const type = (name: string, text: string) => typeIn(`[name="${name}"]`, text);
const unfold = async (name: string) => { await js(`__find(${JSON.stringify(T(name))}).click()`); await sleep(150); }; // a folded row (Fold.vue) opened by its name

return {
  async autoSend() { // the agents let write into a one-on-one by themselves today, each taken back here (src/autoSend.ts)
    const leave = { chatId: 'c1', title: 'Олена Приклад', project: 'soroka', until: Date.now() + 3_600_000, sent: [] };
    await load('ai', { settings: { agentAccess: true }, answers: { 'access:state': { claude: '' }, 'autosend:list': [leave], 'autosend:revoke': [] } });
    const line = T('set.autoSendLine', { project: 'soroka', chat: 'Олена Приклад' });
    const was = await shown(line);
    await js(`__find(${JSON.stringify(line)}).click()`); // its line is not the switch's
    await sleep(200);
    const kept = !(await sets()).length;
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(T('act.revoke'))}).click()`);
    await sleep(200);
    const asked = (await calls()).filter(c => c[0] === 'autosend:revoke').map(c => c.slice(1));
    check('autoSend: today\'s leaves under «Доступ агентів», each taken back with its button; a click on its line leaves the switch be', was && kept && JSON.stringify(asked) === JSON.stringify([['c1', 'soroka']])
      && !(await shown(line)), JSON.stringify({ was, kept, asked }));
  },
  async agentAccess() {
    await load('ai', { settings: { agentAccess: true }, answers: { 'access:state': { claude: '', codex: 'config locked' } } });
    const failed = `Codex — ${T('set.error', { text: 'config locked' })}`; // an error in the warn colour, not as «додано»
    const lines = [await shown(T('set.agentAccess')), await shown(`Claude Code — ${T('set.accessDone')}`), await shown(failed),
      await js(`__find(${JSON.stringify(failed)}).classList.contains('warn')`)];
    await js(`document.querySelector('[name="agentAccess"]').click()`);
    await sleep(300);
    const saved = (await sets()).some(p => p.agentAccess === false), asked = (await calls()).filter(c => c[0] === 'access:state').length;
    const added = `Claude Code — ${T('set.accessDone')}`;
    // switched off: the programs no longer have it; one that failed to take it out still says so
    const offNoAdded = !(await shown(added)) && (await shown('Claude Code')) && (await shown(failed));
    await load('ai', { answers: { 'access:state': { claude: '' } } }); // off, after a run that took it out
    const offNames = (await shown('Claude Code')) && !(await shown(added));
    await load('ai', { answers: { 'access:state': { claude: null } } });
    const notRun = (await shown('Claude Code')) && !(await shown(added));
    await load('ai', { answers: { 'access:state': {} } });
    const none = !(await shown(T('set.agentAccess')));
    await load('ai', { settings: { agentAccess: true }, answers: { 'access:state': { claude: '' } } });
    await sleep(200);
    const onShown = await js(`document.querySelector('[name="agentAccess"]').checked`);
    check('agentAccess: on, each program found with «додано» or its error (warn); the switch saves and asks again; off, names without «додано», an error still shown; a program not run yet named alone; no program, no row; on shows on',
      lines.every(Boolean) && saved && asked >= 2 && offNoAdded && offNames && notRun && none && onShown, JSON.stringify({ lines, saved, asked, offNoAdded, offNames, notRun, none, onShown }));
  },
  async triage() {
    const day = 'Fri Dec 04 2026', count = { day, judged: 50, marked: 34, answered: 2 };
    await load('ai', { settings: { triage: true }, status: { triage: count } });
    const label = await js(`new Date(${JSON.stringify(day)}).toLocaleDateString('uk-UA', { weekday: 'short', day: 'numeric', month: 'numeric' })`);
    const line = T('set.triageTrial', { day: label, n: 34, m: 50, k: 2 });
    const on = [await shown(line), await js(`!!document.querySelector('[name="triageModel"]')?.checkVisibility()`), await shown(T('set.triageModel'))];
    await load('ai', { status: { triage: count } }); // the switch off
    const off = !(await shown(line));
    await load('notify', { settings: { triage: true } });
    const notThere = !(await shown(T('set.triage'))) && !(await shown(T('set.triageModel')));
    check('triage: in «ШІ», the last day\'s count under the switch while it is on; its model among the models; not in «Сповіщення»', on.every(Boolean) && off && notThere, JSON.stringify({ on, off, notThere }));
  },
  async takes() { // «Сама береться за питання» (src/takes.ts): only with Claude Code signed in, only with a folder to look in
    const dir = { projectDir: 'C:\\Projects' }, day = T('set.takePerDayNote');
    const kasa = { id: '19:kasa@thread.tacv2', title: 'Команда каси' }, code = { id: '19:code@thread.tacv2', title: 'Команда · Питання до коду' }, all = { id: '19:all@thread.tacv2', title: 'Команда · Загальний' };
    const group = { id: '19:project@thread.v2', title: 'Команда проєкту' }, person = { id: '19:me_olena@unq.gbl.spaces', title: 'Олена Приклад' }, petro = { id: '19:me_petro@unq.gbl.spaces', title: 'Петро Тест' };
    const rows = async () => [await shown(T('set.takes')), await shown(T('set.takeFolder')), await shown(T('set.takeChannelsNote')), await shown(T('set.takePerDay')), await shown(`${T('set.takenToday', { n: 2 })} ${day}`)];
    await load('ai');
    const none = await rows();
    await js(`document.getElementById('takeFolder').click()`);
    await sleep(300);
    const picked = await sets(), then = await rows();
    await load('ai', { settings: { ...dir, takeChannels: [person], takePerDay: '20' }, status: { takes: { [person.id]: 1, '19:gone@thread.tacv2': 1 } } });
    const two = await rows(), value = await js(`document.querySelector('[name="takePerDay"]').value`);
    await js(`(e => { e.value = '5'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="takePerDay"]'))`);
    await sleep(300);
    const fewer = (await sets()).at(-1);
    await load('ai', { settings: { ...dir, takeChannels: [person], aiOff: true } });
    const aiOff = await rows();
    await load('ai', { settings: { ...dir, takeChannels: [person] }, status: { ai: [{ id: 'claude', name: 'Claude Code', path: 'x', ready: false }, { id: 'codex', name: 'Codex', path: 'x', ready: true }] } });
    const signedOut = await rows();
    const f = false, t = true;
    check('takes: with no projects folder the group asks for one, then has the list, and once something is in it the number a day with today\'s count',
      same([none, then, two, value], [[t, t, f, f, f], [t, f, t, f, f], [t, f, t, t, t], '20']) && same([picked, fewer], [[{ projectDir: 'C:\\Projects' }], { takePerDay: '5' }]),
      JSON.stringify({ none, picked, then, two, value, fewer }));
    check('takes: hidden whole without Claude Code signed in, or with «Do not use AI»', same([aiOff, signedOut], [[f, f, f, f, f], [f, f, f, f, f]]), JSON.stringify({ aiOff, signedOut }));

    // the list: channels, group chats and people in one, added from those written in lately, one with ✕ each, all of it saved whole
    const gone = { id: '19:old@thread.tacv2', title: 'Команда · Архів' };
    const list = async () => await js(`[...document.querySelectorAll('.row.place')].filter(e => e.checkVisibility()).map(e => e.querySelector('.text > span').textContent)`);
    const from = async () => await js(`[...document.querySelectorAll('#takeAdd optgroup')].map(g => [g.label, ...[...g.children].map(o => o.textContent)])`);
    const change = async (sel: string, value: string) => { await js(`(e => { e.value = ${lit(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); })(${sel})`); await sleep(300); };
    const add = (id: string) => change(`document.getElementById('takeAdd')`, id), last = async () => (await sets()).at(-1)?.takeChannels;
    const [ofChannels, ofGroups, ofPeople] = [T('summary.channels'), T('set.takeGroups'), T('set.takePeople')];
    await load('ai', { settings: { ...dir, takeChannels: [gone] } });
    const one = [await list(), await from()];
    await add(kasa.id); await add(group.id); await add(person.id);
    const four = [await list(), await from()], added = (await sets()).map(s => s.takeChannels), empty = await js(`document.getElementById('takeAdd').value`);
    await js(`document.querySelector('.row.place .remove').click()`);
    await sleep(300);
    const less = await list(), left = await last();
    await load('general', { settings: { ...dir, takeChannels: Array.from({ length: 50 }, (_, i) => ({ id: `19:${i}@thread.tacv2`, title: `Канал ${i}` })) } });
    const full = await js(`document.getElementById('takeAdd').disabled`);
    await load('general', { settings: dir });
    const searched = await js(`document.getElementById('takeAdd').disabled`);
    await load('ai', { settings: { takeChannels: [kasa] } });
    const noFolder = await list();
    check('takes: channels, group chats and people added from those written in lately, taken out with ✕; one gone from them keeps its name; 50 at most; no folder, none shown',
      same([one, four, less, noFolder], [[[gone.title], [[ofChannels, kasa.title, code.title, all.title], [ofGroups, group.title], [ofPeople, person.title, petro.title]]],
        [[gone.title, kasa.title, group.title, person.title], [[ofChannels, code.title, all.title], [ofPeople, petro.title]]], [kasa.title, group.title, person.title], []])
        && same([added, left, empty], [[[gone, kasa], [gone, kasa, group], [gone, kasa, group, person]], [kasa, group, person], '']) && full && !searched,
      JSON.stringify({ one, four, less, noFolder, added, left, empty, full, searched }));

    // the foot of the page promises that nothing goes without «Send» only while that holds
    const foot = async (settings: object) => { await load('ai', { settings: { ...dir, ...settings } }); return js(`document.getElementById('status').textContent`); };
    const feet = [await foot({ takeChannels: [kasa] }), await foot({ takeChannels: [kasa, { ...group, does: 'mark' }] }), await foot({ takeChannels: [{ ...kasa, does: 'own' }], aiOff: true })];
    check('takes: the foot of the page does not promise «nothing without Send» where Soroka writes by itself', same(feet, [T('set.footer'), T('set.footerItself'), T('set.footer')]), JSON.stringify(feet));

    // what Soroka does in each: chosen in its row, with its note; more than a card is asked about first, by the words it will write
    const row = (n: number) => `document.querySelectorAll('.row.place')[${n}]`, does = (n: number, v: string) => change(`${row(n)}.querySelector('.ctl select')`, v);
    const seen = async (n: number) => await js(`(r => [r.querySelector('.ctl select')?.value ?? null, r.querySelector('.note').textContent, [...r.querySelectorAll('.asks button')].map(b => b.textContent)])(${row(n)})`);
    const press = async (n: number, i: number) => { await js(`${row(n)}.querySelectorAll('.asks button')[${i}].click()`); await sleep(300); };
    const [cardNote, markNote, ownNote, personNote] = ['card', 'mark', 'own', 'person'].map(k => T(`set.takeNote.${k}`)), both = [T('set.takeOn'), T('set.mailCancel')];
    const asks = (mode: string, c: { title: string }, mark: string) => T(`set.takeAsk.${mode}`, { title: c.title, mark });
    await load('ai', { settings: { ...dir, takeChannels: [kasa, group, person] } });
    const first = [await seen(0), await seen(1), await seen(2)];
    await does(0, 'mark');
    const asked = await seen(0), notYet = (await sets()).length;
    await press(0, 1);
    const back = await seen(0), still = (await sets()).length;
    await does(0, 'mark'); await press(0, 0);
    const marks = await seen(0), saved = [await last()];
    await does(1, 'own');
    const ownAsked = await seen(1);
    await press(1, 0);
    const own = await seen(1);
    saved.push(await last());
    await does(1, 'mark'); // less than before: nothing to ask
    saved.push(await last());
    await does(1, '');
    saved.push(await last());
    await does(0, 'own'); // more than «mark»: asked again; taken out meanwhile, the question goes with its row
    await js(`${row(0)}.querySelector('.remove').click()`);
    await sleep(300);
    const after = [await seen(0), await last()];
    await load('ai', { settings: { ...dir, takenText: '💪 Беру', takeChannels: [kasa] } });
    await does(0, 'own');
    const words = (await seen(0))[1];
    await load('ai', { settings: { ...dir, takenText: '👀', takeChannels: [kasa] } });
    await does(0, 'own');
    const emoji = (await seen(0))[1]; // Soroka writes words there (src/later.ts itsMark)
    const post = T('post.taken'), chat = T('chat.taken');
    check('takes: a channel and a group chat start with a card alone, a person has no other; to write by itself is confirmed once, with the words it will write',
      same(first, [['', cardNote, []], ['', cardNote, []], [null, personNote, []]])
        && same([asked, notYet, back, still], [['mark', asks('mark', kasa, post), both], 0, ['', cardNote, []], 0])
        && same([marks, ownAsked, own], [['mark', markNote, []], ['own', `${asks('own', group, chat)} ${T('set.takeAsk.outside')}`, both], ['own', ownNote, []]])
        && same(saved, [[{ ...kasa, does: 'mark' }, group, person], [{ ...kasa, does: 'mark' }, { ...group, does: 'own' }, person], [{ ...kasa, does: 'mark' }, { ...group, does: 'mark' }, person], [{ ...kasa, does: 'mark' }, group, person]])
        && same(after, [['', cardNote, []], [group, person]]) && words === asks('own', kasa, '💪 Беру') && emoji === asks('own', kasa, post),
      JSON.stringify({ first, asked, notYet, back, still, marks, ownAsked, own, saved, after, words, emoji }));

    // how long it waits for the others and how many a day, of each: a person is not waited for; kept with what is changed next
    const own2 = { ...kasa, does: 'own', wait: 30, perDay: 50 };
    await load('ai', { settings: { ...dir, takeChannels: [own2, group, person] }, status: { takes: { [kasa.id]: 4, [person.id]: 6 } } });
    const limits = async (n: number) => await js(`(l => l && [[...l.querySelectorAll('select')].map(s => [s.value, s.getAttribute('aria-label')]), [...l.childNodes].filter(x => x.nodeType === 3).map(x => x.data.trim()).filter(Boolean).join(' | ')])(${row(n)}.querySelector('.limits'))`);
    const [waitOf, dayOf] = [(c: { title: string }) => `${T('set.takeWait')}: ${c.title}`, (c: { title: string }) => `${T('set.takeOwnDay')}: ${c.title}`], upTo = `· ${T('set.takeUpTo')}`, a = T('set.takeADay');
    const three = [await limits(0), await limits(1), await limits(2)], all2 = await shown(`${T('set.takenToday', { n: 10 })} ${day}`);
    const options = await js(`[...${row(0)}.querySelectorAll('.limits select')].map(s => [...s.options].map(o => o.textContent))`);
    await change(`${row(1)}.querySelectorAll('.limits select')[0]`, '0');
    await change(`${row(2)}.querySelector('.limits select')`, '100');
    await does(0, 'mark');
    const kept = await last();
    await does(0, 'own');
    const hid = await limits(0);
    check('takes: each channel and group chat has its wait and its number a day, a person the number alone, with today\'s count; they are kept as the rest changes, and give way to the question',
      same(three, [[[['30', waitOf(kasa)], ['50', dayOf(kasa)]], `${T('set.takeWait')} | ${upTo} | ${a} · ${T('set.takeToday', { n: 4 })}`], [[['60', waitOf(group)], ['10', dayOf(group)]], `${T('set.takeWait')} | ${upTo} | ${a}`],
        [[['20', dayOf(person)]], `${T('set.takeUpToFirst')} | ${a} · ${T('set.takeToday', { n: 6 })}`]])
        && same(options, [[T('set.takeSeconds', { n: 0 }), T('set.takeSeconds', { n: 30 }), ...[1, 2, 5].map(n => T('set.takeMinutes', { n }))], ['3', '5', '10', '20', '50', '100']])
        && same(kept, [{ ...own2, does: 'mark' }, { ...group, wait: 0 }, { ...person, perDay: 100 }]) && all2 && hid === null, JSON.stringify({ three, options, kept, all2, hid }));
  },
  async save() {
    await load();
    await js(`(e => { e.value = 'dark'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="theme"]'))`);
    await sleep(300);
    check('save: a changed choice is saved', (await sets()).some(p => p.theme === 'dark'), JSON.stringify(await sets()));
  },
  async refuse() {
    await load();
    await type('jiraUrl', 'http://x');
    await js(`document.activeElement.blur()`);
    await sleep(400);
    const [invalid, value] = await js(`(e => [e.getAttribute('aria-invalid'), e.value])(document.querySelector('[name="jiraUrl"]'))`);
    check('refuse: a refused value turns red and stays', invalid === 'true' && value === 'http://x', `${invalid} ${value}`);
  },
  async keep() {
    await load('notify'); // the field's section: a field of a hidden one takes no typing
    await type('keywords', 'abc');
    await js(`(e => { e.value = 'dark'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="theme"]'))`); // a save answer meanwhile
    await sleep(3500); // a status refresh meanwhile
    const [value, focused] = await js(`(e => [e.value, document.activeElement === e])(document.querySelector('[name="keywords"]'))`);
    check('keep: the field being typed in keeps its text', value === 'abc' && focused, `${value} ${focused}`);
  },
  async closeSaves() {
    await load('notify');
    await type('keywords', 'xyz');
    await js(`document.activeElement?.blur(); document.documentElement.classList.add('leaving')`); // what closeSettings() runs
    await sleep(400);
    check('closeSaves: closing saves the text typed', (await sets()).some(p => p.keywords === 'xyz'), JSON.stringify(await sets()));
  },
  async esc() {
    await load();
    await key('Escape');
    check('esc: Esc closes', (await calls()).some(c => c[0] === 'settings:close'));
  },
  async column() {
    // the scroll area's right edge and inner width, the column's left edge and width
    const box = () => js(`(p => { const i = document.querySelector('.inner').getBoundingClientRect(); return [p.getBoundingClientRect().right, p.clientWidth, i.left, i.width]; })(document.querySelector('.pane'))`);
    await load();
    const short = await box();
    check('column: the scroll area reaches the window edge, the column by the menu', short[0] === 1000 && short[2] === 220, JSON.stringify(short));
    await load('status', { settings: { statusWindows: Array.from({ length: 10 }, () => ({ days: [1], from: '10:00', to: '11:00', status: '' })) } }); // taller than the window
    await unfold('set.statusSchedule');
    const tall = await box();
    check('column: a section taller than the window moves nothing sideways', JSON.stringify(tall) === JSON.stringify(short), `${JSON.stringify(short)} ${JSON.stringify(tall)}`);
    await size(1400, 900);
    await load();
    const wide = await box();
    await size(1000, 1000);
    check('column: a wide window widens the column to 1000 px, by the menu', wide[0] === 1400 && wide[2] === 220 && wide[3] === 1000, JSON.stringify(wide));
    check('column: no ✕', !(await js(`!!document.querySelector('[title=${JSON.stringify(T('toast.close'))}]')`)));
  },
  async at() {
    await load('ai');
    check('at: ?at=ai opens «ШІ»', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.ai') && await shown(T('set.aiOff')));
    await load();
    check('at: no ?at opens «Загальне»', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.general'));
  },
  async nav() {
    await load();
    await js(`__find(${JSON.stringify(T('set.sec.teams'))}).click()`);
    await sleep(200);
    check('nav: a section on the left opens on the right', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.teams') && await shown(T('set.diag')));
  },
  async sections() {
    await load();
    const nav = await js(`[...document.querySelectorAll('nav button')].map(b => b.textContent.trim())`);
    check('sections: nine, in order', JSON.stringify(nav) === JSON.stringify(['general', 'status', 'notify', 'calls', 'mail', 'replies', 'summary', 'ai', 'teams'].map(s => T(`set.sec.${s}`))), JSON.stringify(nav));
    await load('notify');
    check('sections: the reminders are under «Сповіщення»', !!(await js(`!!document.querySelector('section[data-sec="notify"] [name="remindAfter"]')`)));
    await load('status');
    check('sections: «Статус» has the presence and the schedule', !!(await js(`!!document.querySelector('section[data-sec="status"] [name="presence"]') && !!document.querySelector('section[data-sec="status"] [data-days="statusWindows.0"]')`)));
    await load('calls');
    check('sections: «Дзвінки» has the weak-connection switch', await js(`document.querySelector('section[data-sec="calls"] [name="poorNetVideo"]')?.checked === true`));
  },
  async groups() {
    const heads = () => js(`[...document.querySelectorAll('section:not([hidden]) .block')].filter(b => b.checkVisibility()).map(b => b.querySelector('h3')?.textContent ?? '')`);
    await load('notify');
    const all = await heads();
    check('groups: «Сповіщення» in its groups', JSON.stringify(all) === JSON.stringify(['', T('set.grp.from'), T('set.grp.when'), T('set.sec.remind')]), JSON.stringify(all));
    // with AI off the app has no ready AI (aiuse.ts aiReady): every AI group goes, the switch's own stays (review minor 2026-12-07)
    await load('ai', { settings: { aiOff: true }, status: { ready: false, aiOff: true } });
    const off = await heads();
    check('groups: «Не використовувати ШІ» hides the groups left empty', JSON.stringify(off) === '[""]', JSON.stringify(off));
  },
  async modelNames() {
    await load('ai');
    check('modelNames: the two models by their use', await shown(T('set.modelReplies')) && await shown(T('set.modelSummary')));
  },
  async aiReady() {
    await load('ai');
    const on = await shown(T('set.triage'));
    await load('ai', { status: { ready: false } });
    check('aiReady: no ready AI hides the AI rows', on && !(await shown(T('set.triage'))) && await shown(T('set.aiOff')));
  },
  async aiOff() {
    await load('ai');
    const before = [await shown(T('set.aiOffNote')), await shown(T('set.webChat'))];
    await load('ai', { settings: { aiOff: true } });
    const after = [await shown(T('set.aiOffNote')), await shown(T('set.webChat'))];
    check('aiOff: «Do not use AI» hides the AI rows and shows its note', !before[0] && before[1] && after[0] && !after[1], JSON.stringify({ before, after }));
  },
  async models() {
    await load('ai');
    await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).click()`);
    await sleep(150);
    const busy = [await shown(T('set.modelsChecking')), await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).disabled`), await js(`!!document.querySelector('.spin')`)];
    await sleep(1200);
    const done = [await shown(T('set.modelsChecking')), await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).disabled`)];
    check('models: «check models» shows the spinner till it answers', busy.every(Boolean) && !done[0] && !done[1], JSON.stringify({ busy, done }));
  },
  async styleLearn() {
    await load('replies');
    await unfold('set.styleNote');
    await js(`__find(${JSON.stringify(T('set.styleLearn'))}).click()`);
    await sleep(150);
    const busy = await shown(T('set.styleReading'));
    await sleep(1200);
    check('styleLearn: «learn my style» shows progress, then fills and saves', busy && await shown(T('set.styleDone')) && (await sets()).some(p => p.style === 'Коротко і по ділу.'));
  },
  async workStyleLearn() { // the way they answer at work (2026-12-24): a box of its own, learnt from the channels
    await load('replies');
    await unfold('set.workStyle');
    await js(`document.getElementById('workStyleLearn').click()`);
    await sleep(1200);
    const learnt = [await js(`document.getElementById('workStyle').value`), (await calls()).filter(c => c[0] === 'style:learn').map(c => c[1]), (await sets()).filter(p => 'workStyle' in p || 'style' in p)];
    check('workStyleLearn: learnt at work, into its own box and setting', JSON.stringify(learnt) === JSON.stringify(['Коротко і по ділу.', [true], [{ workStyle: 'Коротко і по ділу.' }]]), JSON.stringify(learnt));
  },
  async taken() { // what goes under a post at «↗ Агент» (2026-12-24): a ready emoji at a click, any other, the user's own words
    const own = T('post.taken'), rest = own.replace('👀 ', ''), field = `document.querySelector('[name="takenText"]')`;
    const press = async (what: string) => { await js(`[...document.querySelectorAll('.taken .emo button')].find(b => b.textContent === ${JSON.stringify(what)}).click()`); await sleep(250); };
    const on = () => js(`[...document.querySelectorAll('.taken [aria-pressed="true"]')].map(b => b.textContent).join()`), saved = async () => (await sets()).flatMap(p => ('takenText' in p ? [p.takenText] : []));
    await load('replies', { answers: { 'emoji:panel': null } });
    const line = () => js(`document.querySelector('.taken .sum').textContent`), was = await line();
    await unfold('set.taken');
    const seen = [was, await on(), await js(`${field}.placeholder`)];
    await press('💪');
    const picked = [await line(), await on()];
    await type('takenText', 'Беру, до вечора відпишу');
    await js(`${field}.blur()`);
    await sleep(250);
    const bare = await on();
    await press('🛠️');
    await press(T('set.takenNone'));
    await press(T('set.takenMore')); // the panel of Windows puts the emoji at the caret: over the one there, or first
    const caret = await js(`[document.activeElement === ${field}, ${field}.selectionStart, ${field}.selectionEnd]`);
    await type('takenText', '🦄Беру, до вечора відпишу');
    await js(`${field}.blur()`);
    await sleep(250);
    await press(T('set.takenMore'));
    const over = await js(`[${field}.selectionStart, ${field}.selectionEnd]`);
    await type('takenText', own); // Soroka's own words typed: as empty, they follow the language
    await js(`${field}.blur()`);
    await sleep(250);
    const got = { seen, picked, bare, caret, over, saved: await saved(), asked: (await calls()).filter(c => c[0] === 'emoji:panel').length };
    check('taken: the line under a post as it goes; an emoji picked, taken off, put from Windows\' panel; the user\'s own words; Soroka\'s own is empty', JSON.stringify(got) === JSON.stringify({
      seen: [own, '👀', own], picked: [`💪 ${rest}`, '💪'], bare: T('set.takenNone'), caret: [true, 0, 0], over: [0, 2],
      saved: [`💪 ${rest}`, 'Беру, до вечора відпишу', '🛠️ Беру, до вечора відпишу', 'Беру, до вечора відпишу', '🦄 Беру, до вечора відпишу', ''], asked: 2 }), JSON.stringify(got));
  },
  async token() {
    const pwd = `(e => !!e && e.checkVisibility())(document.querySelector('input[type="password"]'))`;
    await load();
    const ok = [await shown(T('set.jiraTokenOk', { user: 'Test User' })), !(await js(pwd)), await shown(T('set.jiraTokenDelete'))];
    await load(undefined, { token: { user: 'Test User', other: true, bad: false } });
    const other = [await shown(T('set.jiraTokenOther')), await js(pwd)];
    await load(undefined, { token: { user: 'Test User', other: false, bad: true } });
    const bad = [await shown(T('set.jiraTokenRejected')), await js(pwd)];
    await load(undefined, { token: null });
    const none = [await js(pwd), !(await shown(T('set.jiraTokenDelete'))), !(await shown(T('set.jiraTokenOther')))];
    check('token: works / another address / refused / none', [...ok, ...other, ...bad, ...none].every(Boolean), JSON.stringify({ ok, other, bad, none }));
  },
  async mail() { // the mailboxes connected (rows/MailLogin.vue) and the fields of one (rows/MailForm.vue)
    const WORK = { id: 7, kind: 'exchange', name: 'Робоча', url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', host: 'mail.example.test', server: '', page: true, letters: true, calendar: true, link: false, linkBad: false, linkAway: 0, bad: false };
    const GMAIL = { ...WORK, id: 8, kind: 'gmail', name: 'Gmail', url: '', user: 'olena@gmail.example', host: '', calendar: false };
    // each mailbox: what it is called, its note, its dot, whether the note is a warning, its buttons
    const lines = () => js(`[...document.querySelectorAll('.mbox')].map(e => [e.querySelector('.who > span').textContent, e.querySelector('.note').textContent, e.querySelector('.dot').classList[1] ?? '', e.querySelector('.note').matches('.warn'), [...e.querySelectorAll('button')].map(b => b.textContent)])`);
    // the form: under which mailbox (-1 none of them), its fields, its buttons, its error; null: none
    const form = () => js(`(f => f && ({ after: [...document.querySelectorAll('.mbox')].indexOf(f.previousElementSibling), fields: [...f.querySelectorAll('input')].map(i => i.value), buttons: [...f.querySelectorAll('.ctl button')].map(b => b.textContent), error: f.querySelector('[role=alert]')?.textContent ?? '' }))(document.querySelector('.mform'))`);
    const press = async (label: string, i = 0) => { await js(`[...document.querySelectorAll('.mbox button, .mform button, .madd')].filter(b => b.textContent.trim() === ${JSON.stringify(label)})[${i}].click()`); await sleep(80); };
    const add = () => js(`!!document.querySelector('.madd')`);
    const focus = () => js(`(e => e.getAttribute('aria-label') ?? e.textContent.trim())(document.activeElement)`); // where the keyboard is
    // the kind chosen, its hint, the fields it asks for with what is in them
    const kind = () => js(`(f => [[...f.querySelectorAll('.kinds button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent).join(), [...f.querySelectorAll('.hint')].map(e => e.textContent.trim()).join(' | '), Object.fromEntries([...f.querySelectorAll('input')].map(i => [i.id, i.value]))])(document.querySelector('.mform'))`);
    const OTHER = T('set.mailKindOther'), EX_HINT = T('set.mailHintExchange'), GM_HINT = `${T('set.mailHintGmail')} ${T('set.mailHowApp')} ↗ | ${T('set.mailHintGmailCal')} ${T('set.mailHowIcal')} ↗`, OT_HINT = `${T('set.mailHintOther')} | ${T('set.mailHintOtherCal')}`;
    const [EDIT, DEL, SAVE, CANCEL] = [T('set.mailEdit'), T('set.mailDelete'), T('set.mailSave'), T('set.mailCancel')], work = ['Робоча · mail.example.test', T('set.mailHasAll'), 'ok', false, [EDIT, DEL]];
    const sent = async (channel: string) => (await calls()).filter(c => c[0] === channel).map(c => c.slice(1));

    await load('mail', { mail: [WORK, GMAIL] });
    const two = [await lines(), await form(), await add()];
    check('mail: each mailbox on a line with what it gives, to change or remove; one more can be added',
      same(two, [[work, ['olena@gmail.example · Gmail', T('set.mailHasLetters'), 'ok', false, [EDIT, DEL]]], null, true]), JSON.stringify(two));
    check('mail: the letters\' switch, on', await js(`document.querySelector('section[data-sec="mail"] [name="mailLetters"]')?.checked === true`));
    await press(DEL, 1);
    await sleep(500);
    check('mail: «Видалити» removes that one', same(await sent('mail:remove'), [[8]]), JSON.stringify(await sent('mail:remove')));

    // added: the form under the list, the ones there stay; given up, nothing is sent
    await load('mail', { mail: [WORK] });
    await press(`+ ${T('set.mailAdd')}`);
    const open = [await lines(), await form(), await add(), await js(`document.activeElement.id`)];
    await press(CANCEL);
    const shut = [(await lines()).length, await form(), await add(), (await sent('mail:loginSet')).length], back = [await focus()];
    check('mail: «Додати пошту» opens the empty fields under the list, «Скасувати» closes them', same([open, shut], [[[work], { after: 0, fields: ['', '', ''], buttons: [SAVE, CANCEL], error: '' }, false, 'mailUrl'], [1, null, true, 0]]), JSON.stringify([open, shut]));
    await press(`+ ${T('set.mailAdd')}`);
    for (const [id, text] of [['mailUrl', ' https://home.example.test/ '], ['mailUser', 'two']]) await typeIn(`#${id}`, text!);
    await press(SAVE);
    const early = (await sent('mail:loginSet')).length; // no password yet
    await typeIn('#mailPassword', 'x');
    await js(`__stub.set('mail', ${JSON.stringify([WORK, { ...WORK, id: 9, name: 'two', host: 'home.example.test' }])})`);
    await key('Return');
    await sleep(500);
    const saved = [early, await sent('mail:loginSet'), await form(), (await lines()).length, await shown(T('set.saved'))];
    back.push(await focus());
    check('mail: saved with Enter once every field is filled; then it is in the list, the fields gone', same(saved, [0, [[{ kind: 'exchange', url: 'https://home.example.test/', user: 'two', password: 'x', server: '' }, null]], null, 2, true])
      || same(saved, [0, [[{ kind: 'exchange', url: 'https://home.example.test/', user: 'two', password: 'x', server: '' }]], null, 2, true]), JSON.stringify(saved));

    await press(EDIT, 1);
    await press(CANCEL);
    back.push(await focus());
    check('mail: the fields closed: the keyboard goes back to the button that opened them', same(back, [`+ ${T('set.mailAdd')}`, `+ ${T('set.mailAdd')}`, `${EDIT}: two · home.example.test`]) || same(back, [`+ ${T('set.mailAdd')}`, `+ ${T('set.mailAdd')}`, `${EDIT}: Робоча · home.example.test`]), JSON.stringify(back));

    // one that does not answer: since when, quietly
    const at = new Date(); at.setHours(0, 7, 0, 0);
    await load('mail', { mail: [{ ...WORK, away: at.getTime() }, { ...GMAIL, away: new Date(2026, 0, 5, 18, 5).getTime() }] });
    const quiet = await lines();
    check('mail: one that does not answer says since when, without alarm', same(quiet.map((l: unknown[]) => l.slice(1, 4)), [[T('set.mailSince', { when: '00:07' }), '', false], [T('set.mailSince', { when: '5 січня, 18:05' }), '', false]]), JSON.stringify(quiet));

    // changed: the fields under its own line with what was saved, the password to type
    await load('mail', { mail: [WORK, { ...WORK, id: 9, name: 'two', user: 'two', host: 'home.example.test', url: 'https://home.example.test/', bad: true }], fail: ['mail:loginSet'] });
    const bad = await lines();
    await press(EDIT);
    const first = await form();
    await press(EDIT); // the other one's, now the only button of the name
    const second = await form();
    check('mail: refused: its line says so, the other is as it was; «Змінити» opens the fields under its own line, the password to type',
      same([bad, first, second], [[work, ['two · home.example.test', T('set.mailRejected'), 'warn', true, [EDIT, DEL]]], { after: 0, fields: [WORK.url, WORK.user, ''], buttons: [SAVE, CANCEL], error: '' }, { after: 1, fields: ['https://home.example.test/', 'two', ''], buttons: [SAVE, CANCEL], error: '' }]), JSON.stringify([bad, first, second]));
    await typeIn('#mailPassword', 'x');
    await press(SAVE);
    await sleep(400);
    const failed = [await form(), (await sent('mail:loginSet'))[0]?.[1], await js(`document.querySelector('.mform [role=alert]').matches('.warn')`)];
    check('mail: a save that failed: why, beside the fields, what was typed kept', same(failed, [{ after: 1, fields: ['https://home.example.test/', 'two', 'x'], buttons: [SAVE, CANCEL], error: 'stub: failed' }, 9, true]), JSON.stringify(failed));

    await load('mail', { mail: [] });
    const none = [await lines(), await form(), await add()];
    check('mail: none connected: the fields at once, nothing to go back to', same(none, [[], { after: -1, fields: ['', '', ''], buttons: [SAVE], error: '' }, false]), JSON.stringify(none));
    // the kinds: each with its own fields and hint; what was typed goes over
    const kinds = [await js(`[...document.querySelectorAll('.kinds button')].map(b => b.textContent)`), await kind()];
    await typeIn('#mailUrl', 'https://mail.example.test/');
    await typeIn('#mailUser', 'olena@ukr.net');
    await typeIn('#mailPassword', 'x');
    await press('Gmail');
    kinds.push(await kind());
    await press(OTHER);
    kinds.push(await kind());
    await press('Exchange');
    kinds.push(await kind());
    check('mail: three kinds, each with its fields and hint; what was typed stays', same(kinds, [['Exchange', 'Gmail', OTHER], ['Exchange', EX_HINT, { mailUrl: '', mailUser: '', mailPassword: '' }],
      ['Gmail', GM_HINT, { mailUser: 'olena@ukr.net', mailPassword: 'x', mailIcal: '' }], [OTHER, OT_HINT, { mailUser: 'olena@ukr.net', mailPassword: 'x', mailServer: 'imap.ukr.net', mailPage: 'https://mail.ukr.net', mailIcal: '' }],
      ['Exchange', EX_HINT, { mailUrl: 'https://mail.example.test/', mailUser: 'olena@ukr.net', mailPassword: 'x' }]]), JSON.stringify(kinds));

    // another mail's server and page by its address, till the user types their own
    await press(OTHER);
    const filled: unknown[] = [], put = async (id: string, text: string) => { await typeIn(`#${id}`, text); await sleep(60); filled.push(Object.values((await kind())[2]).slice(2, 4)); };
    await put('mailUser', 'olena@icloud.com');
    await put('mailUser', 'olena@example.test');
    await put('mailServer', 'imap.example.test');
    await put('mailUser', 'olena@yahoo.com');
    check('mail: the server and the page by the address, not over what the user typed', same(filled, [['imap.mail.me.com', 'https://www.icloud.com/mail'], ['', ''], ['imap.example.test', ''], ['imap.example.test', 'https://mail.yahoo.com']]), JSON.stringify(filled));
    await typeIn('#mailServer', '');
    await press(SAVE);
    const noServer = (await sent('mail:loginSet')).length;
    await typeIn('#mailServer', 'imap.example.test');
    await press(SAVE);
    await sleep(500);
    check('mail: another mail goes with its server and page, not without the server', same([noServer, (await sent('mail:loginSet')).map(c => c[0])], [0, [{ kind: 'imap', url: 'https://mail.yahoo.com', user: 'olena@yahoo.com', password: 'x', server: 'imap.example.test', ical: '' }]]), JSON.stringify(await sent('mail:loginSet')));

    // Gmail: the help about the app password; refused: said under its own kind alone
    await load('mail', { mail: [], fail: ['mail:loginSet'] });
    await press('Gmail');
    await js(`document.querySelector('.mform .link').click()`);
    await typeIn('#mailUser', 'olena@gmail.example');
    await typeIn('#mailPassword', 'abcd efgh ijkl mnop');
    await key('Return');
    await sleep(400);
    const said = [(await form()).error];
    await press('Exchange');
    said.push((await form()).error);
    await press('Gmail');
    said.push((await form()).error);
    check('mail: Gmail: an address and a password, how to get one; why it was refused stays with its kind', same([await sent('open:link'), (await sent('mail:loginSet'))[0]?.[0], said],
      [[['https://support.google.com/accounts/answer/185833']], { kind: 'gmail', url: '', user: 'olena@gmail.example', password: 'abcd efgh ijkl mnop', server: '', ical: '' }, ['stub: failed', '', 'stub: failed']]), JSON.stringify([await sent('open:link'), await sent('mail:loginSet'), said]));

    // one of another kind changed: its own fields, as they were saved
    await load('mail', { mail: [GMAIL, { ...GMAIL, id: 10, kind: 'imap', name: 'ukr.net', user: 'olena@ukr.net', url: 'https://mail.ukr.net', host: 'imap.my.example', server: 'imap.my.example' }] });
    await press(EDIT);
    const its = [await kind(), await js(`document.activeElement.id`)];
    await press(EDIT);
    its.push(await kind());
    check('mail: «Змінити» opens the kind it is, with its own fields', same(its, [['Gmail', GM_HINT, { mailUser: 'olena@gmail.example', mailPassword: '', mailIcal: '' }], 'mailIcal', [OTHER, OT_HINT, { mailUser: 'olena@ukr.net', mailPassword: '', mailServer: 'imap.my.example', mailPage: 'https://mail.ukr.net', mailIcal: '' }]]), JSON.stringify(its));

    // the calendar's link: added to a mailbox saved before, its password not typed again; hidden as a password is; taken away alone
    const hints = () => js(`Object.fromEntries([...document.querySelectorAll('.mform input')].map(i => [i.id, i.placeholder]))`), last = async () => (await sent('mail:loginSet')).at(-1);
    await load('mail', { mail: [GMAIL], fail: ['mail:loginSet'] });
    await press(EDIT);
    await js(`document.querySelectorAll('.mform .link')[1].click()`);
    const ical = [await hints(), await js(`document.getElementById('mailIcal').type`), (await form()).buttons, await sent('open:link')];
    await press(SAVE);
    await sleep(300);
    ical.push(await last()); // nothing typed, but all of it is saved: no harm
    await typeIn('#mailIcal', ' https://calendar.example.test/a.ics ');
    await key('Return');
    await sleep(300);
    ical.push(await last());
    check('mail: a calendar added to a Gmail saved before: its password need not be typed again', same(ical, [{ mailUser: T('set.mailUserGmail'), mailPassword: T('set.mailKept'), mailIcal: T('set.mailIcal') }, 'password', [SAVE, CANCEL], [['https://support.google.com/calendar/answer/37648']],
      [{ kind: 'gmail', url: '', user: 'olena@gmail.example', password: '', server: '', ical: '' }, 8], [{ kind: 'gmail', url: '', user: 'olena@gmail.example', password: '', server: '', ical: 'https://calendar.example.test/a.ics' }, 8]]), JSON.stringify(ical));
    await typeIn('#mailUser', 'other@gmail.example'); // another address: nothing of the saved one goes with it
    const anew = [await hints()];
    await typeIn('#mailIcal', '');
    const before = (await sent('mail:loginSet')).length;
    await press(SAVE);
    anew.push((await sent('mail:loginSet')).length - before);
    check('mail: another address: its password and link are to be typed', same(anew, [{ mailUser: T('set.mailUserGmail'), mailPassword: T('set.mailPasswordApp'), mailIcal: T('set.mailIcal') }, 0]), JSON.stringify(anew));

    const LINKED = { ...GMAIL, calendar: true, link: true }, ALONE = { ...LINKED, id: 9, kind: 'imap', name: 'example.com', user: 'olena@example.com', host: 'example.com', page: false, letters: false };
    await load('mail', { mail: [LINKED, ALONE] });
    const has = await lines();
    await press(EDIT);
    const off = [await hints(), (await form()).buttons];
    await typeIn('#mailUser', 'other@gmail.example'); // the calendar stays with another address, said by its field
    const kept = [(await hints()).mailIcal, (await form()).buttons.length, (await hints()).mailPassword];
    await typeIn('#mailUser', LINKED.user);
    check('mail: another address keeps the calendar, not the password', same(kept, [T('set.mailIcalKept'), 3, T('set.mailPasswordApp')]), JSON.stringify(kept));
    await press(T('set.mailIcalOff'));
    await sleep(300);
    off.push(await last());
    await press(EDIT, 1);
    off.push((await form()).buttons, await hints());
    check('mail: letters and a calendar, a calendar alone; the calendar can be taken away from the letters', same([has.map((l: unknown[]) => l.slice(0, 3)), off], [[['olena@gmail.example · Gmail', T('set.mailHasAll'), 'ok'], ['olena@example.com · example.com', T('set.mailHasCalendar'), 'ok']],
      [{ mailUser: T('set.mailUserGmail'), mailPassword: T('set.mailKept'), mailIcal: T('set.mailIcalKept') }, [T('set.mailIcalOff'), SAVE, CANCEL], [{ kind: 'gmail', url: '', user: 'olena@gmail.example', password: '', server: '', ical: null }, 8], [SAVE, CANCEL],
        { mailUser: T('set.mailUserOther'), mailPassword: T('set.mailPassword'), mailServer: T('set.mailServer'), mailPage: T('set.mailPage'), mailIcal: T('set.mailIcalKept') }]]), JSON.stringify([has, off]));
    await load('mail', { mail: [{ ...LINKED, linkBad: true, linkAway: at.getTime() }, { ...LINKED, linkAway: at.getTime() }, { ...LINKED, bad: true, linkBad: true }] });
    const ills = await js(`[...document.querySelectorAll('.mbox')].map(e => [[...e.querySelectorAll('.note')].map(n => [n.textContent, n.matches('.warn')]), e.querySelector('.dot').classList[1] ?? ''])`), GONE = [T('set.mailIcalGone'), true];
    check('mail: what is wrong with the letters and with the calendar, each by itself', same(ills, [[[GONE], 'warn'], [[[T('set.mailIcalSince', { when: '00:07' }), false]], ''], [[[T('set.mailRejected'), true], GONE], 'warn']]), JSON.stringify(ills));

    // the keyboard: to the link where it is what is wrong or all there is, to the password where that is refused
    await load('mail', { mail: [{ ...ALONE, linkBad: true }, { ...LINKED, linkBad: true }, { ...LINKED, id: 10, bad: true }, WORK] });
    const at_: string[] = [];
    for (let i = 0; i < 4; i++) { await press(EDIT, i); at_.push(await js('document.activeElement.id')); await press(CANCEL); }
    check('mail: «Змінити» puts the keyboard where something is to be typed', same(at_, ['mailIcal', 'mailIcal', 'mailPassword', 'mailPassword']), JSON.stringify(at_));

    // a calendar alone: no password, no server
    await load('mail', { mail: [] });
    await press(OTHER);
    await typeIn('#mailUser', 'olena@example.com');
    await press(SAVE);
    const nothing = (await sent('mail:loginSet')).length;
    await typeIn('#mailIcal', 'webcal://example.com/a.ics');
    await press(SAVE);
    await sleep(300);
    check('mail: another mail by its calendar alone', same([nothing, (await last())?.[0]], [0, { kind: 'imap', url: '', user: 'olena@example.com', password: '', server: '', ical: 'webcal://example.com/a.ics' }]), JSON.stringify([nothing, await last()]));

    await size(600, 1000);
    await load('mail', { mail: [WORK] });
    await press(`+ ${T('set.mailAdd')}`);
    const fits: unknown[] = [];
    for (const k of ['Gmail', OTHER, 'Exchange']) { await press(k); fits.push(await js(`[document.documentElement.scrollWidth, (([a, b]) => Math.abs(a - b) < 10)([...document.querySelectorAll('.mform .ctl button')].map(e => e.getBoundingClientRect().top)), [...document.querySelectorAll('.mform input, .mform button')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 60 && e.checkVisibility(); })]`)); }
    check('mail: each kind fits a narrow window, its two buttons side by side', same(fits, Array(3).fill([600, true, true])), JSON.stringify(fits));
    await load('mail', { mail: [LINKED] });
    await press(EDIT);
    const row = await js(`(t => [t.length, Math.max(...t) - Math.min(...t) < 10, document.documentElement.scrollWidth])([...document.querySelectorAll('#mailIcal, .mform .ctl button')].map(e => e.getBoundingClientRect().top))`);
    check('mail: a narrow window: the calendar\'s field and its three buttons in one row', same(row, [4, true, 600]), JSON.stringify(row));
    await load('mail', { mail: [{ ...WORK, id: 6, host: `${'довга-адреса.'.repeat(9)}test` }, WORK] });
    await press(EDIT, 1);
    const narrow = await js(`[document.documentElement.scrollWidth, (t => Math.max(...t) - Math.min(...t) < 10)([...document.querySelectorAll('#mailUser, .mform .ctl button')].map(e => e.getBoundingClientRect().top)), [...document.querySelectorAll('.mbox button, .mform input, .mform button')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.checkVisibility(); })]`);
    await size(1000, 1000);
    check('mail: a narrow window, a long address: nothing sticks out, the buttons beside the fields', same(narrow, [600, true, true]), JSON.stringify(narrow));
  },
  async note() {
    await load('ai');
    const short = T('set.triageShort'), full = T('set.triageNote');
    await js(`__find(${JSON.stringify(short)}).click()`);
    await sleep(100);
    const opened = await shown(full);
    await js(`__find(${JSON.stringify(full)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    await sleep(100);
    check('note: a short note opens its full text on click and closes on Enter', opened && await shown(short));
  },
  async customAi() {
    await load('replies');
    const style = await shown(T('set.styleNote'));
    await load('replies', { status: { ready: false } });
    const styleOff = !(await shown(T('set.styleNote')));
    await load('ai');
    const own = [await shown(T('set.agent')), await shown(T('set.projectDir'))];
    await load('ai', { settings: { aiOff: true } });
    const ownOff = [!(await shown(T('set.agent'))), !(await shown(T('set.projectDir')))];
    check('customAi: rows of their own hide as their setting (style: no ready AI; agent, folder: AI off)', [style, styleOff, ...own, ...ownOff].every(Boolean),
      JSON.stringify({ style, styleOff, own, ownOff }));
  },
  async selfCheckFails() {
    await load('teams', { fail: ['teams:check'] });
    await js(`__find(${JSON.stringify(T('set.check'))}).click()`);
    await sleep(600);
    check('selfCheckFails: a failed check does not stay «checking»', !(await shown(T('set.checking'))));
  },
  async tokenEnterTwice() {
    await load(undefined, { token: null });
    await js(`(e => { e.value = 'tok'; e.dispatchEvent(new Event('input')); for (let i = 0; i < 2; i++) e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })(document.querySelector('input[type="password"]'))`);
    await sleep(600);
    const n = (await calls()).filter(c => c[0] === 'jira:tokenSet').length;
    check('tokenEnterTwice: Enter while saving sends the token once', n === 1, `${n} calls`);
  },
  async switchTruthy() {
    await load('notify', { settings: { groups: 'x' } }); // a hand-edited file: the app takes it as on
    check('switchTruthy: a switch whose value is not a boolean shows as the app takes it', await js(`document.querySelector('[name="groups"]').checked`));
  },
  async jiraLong() {
    await load();
    const long = `https://jira.example.com/${'a'.repeat(230)}`;
    await type('jiraUrl', long);
    await js(`document.activeElement.blur()`);
    await sleep(400);
    const [invalid, length] = await js(`(e => [e.getAttribute('aria-invalid'), e.value.length])(document.querySelector('[name="jiraUrl"]'))`);
    check('jiraLong: a too-long Jira address is refused in red, not cut', invalid === 'true' && length === long.length, `${invalid} ${length}`);
  },
  async fullScreen() {
    await load('notify');
    check('fullScreen: the full-screen row shows its value', (await js(`document.querySelector('[name="fullScreen"]').value`)) === 'urgent' && await shown(T('set.fullScreen')));
  },
  async statusSchedule() {
    await load('status');
    await unfold('set.statusSchedule');
    const row = await js(`[0, 1].flatMap(i => ['from', 'to'].map(f => document.querySelector('input[type="time"][name="statusWindows.' + i + '.' + f + '"]')?.value)
      .concat(document.querySelector('select[name="statusWindows.' + i + '.status"]')?.options.length,
        [...document.querySelectorAll('[data-days="statusWindows.' + i + '"] [data-day]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.day).join('')))`);
    check('statusSchedule: two windows with their times, five statuses and Mon–Fri each, in Status',
      JSON.stringify(row) === JSON.stringify(['13:00', '14:00', 5, '12345', '19:00', '09:00', 5, '12345']) && await shown(T('set.statusSchedule')), JSON.stringify(row));
    await js(`(e => { e.value = 'Away'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="statusWindows.0.status"]'))`);
    await sleep(300);
    check('statusSchedule: a status picked is saved', (await sets()).some(p => p.statusWindows?.[0].status === 'Away'), JSON.stringify(await sets()));
    await js(`__find(${JSON.stringify(T('set.windowAdd'))}).click()`);
    await sleep(300);
    const added = (await sets()).at(-1)?.statusWindows;
    check('statusSchedule: «+ window» adds a third line, saved', added?.length === 3 && !!(await js(`!!document.querySelector('[name="statusWindows.2.from"]')`)), JSON.stringify(added));
    await js(`document.querySelectorAll('button[aria-label=${JSON.stringify(T('set.windowRemove'))}]')[2].click()`);
    await sleep(300);
    check('statusSchedule: «✕» removes it, saved', (await sets()).at(-1)?.statusWindows?.length === 2, JSON.stringify((await sets()).at(-1)));
  },
  async statusDays() {
    await load('status');
    await unfold('set.statusSchedule');
    await js(`document.querySelector('[data-days="statusWindows.0"] [data-day="0"]').click()`);
    await sleep(300);
    check('statusDays: Sunday ticked on a window saves 0 with the rest', JSON.stringify((await sets()).at(-1)?.statusWindows?.[0].days) === '[0,1,2,3,4,5]', JSON.stringify(await sets()));
    const ten = Array.from({ length: 10 }, () => ({ days: [1], from: '10:00', to: '11:00', status: '' }));
    await load('status', { settings: { statusWindows: ten } });
    await unfold('set.statusSchedule');
    check('statusDays: at 10 windows no «+ window»', !(await shown(T('set.windowAdd'))) && (await js(`!!document.querySelector('[name="statusWindows.9.from"]')`)));
  },
  async statusAllDay() {
    await load('status');
    await unfold('set.statusSchedule');
    const look = () => js(`(i => [document.querySelector('[name="statusWindows.' + i + '.allDay"]')?.getAttribute('aria-pressed'),
      getComputedStyle(document.querySelector('[name="statusWindows.' + i + '.from"]')).visibility])(1)`);
    check('statusAllDay: a window of hours: «All day» not pressed, its times shown', JSON.stringify(await look()) === '["false","visible"]', JSON.stringify(await look()));
    // a table: the days over the times, «All day» over the status and as wide, on every line alike
    const cols = await js(`[0, 1].map(i => ['[data-days="statusWindows.' + i + '"]', '[name="statusWindows.' + i + '.allDay"]', '[name="statusWindows.' + i + '.status"]']
      .map(s => (r => [Math.round(r.left), Math.round(r.width)])(document.querySelector(s).getBoundingClientRect())))`);
    check('statusAllDay: «All day» over the status, as wide; the lines alike', JSON.stringify(cols[0][1]) === JSON.stringify(cols[0][2])
      && JSON.stringify(cols[0]) === JSON.stringify(cols[1]), JSON.stringify(cols));
    await js(`document.querySelector('[name="statusWindows.1.allDay"]').click()`);
    await sleep(300);
    const on = (await sets()).at(-1)?.statusWindows?.[1];
    check('statusAllDay: pressed, the window is 00:00–00:00, saved; the times give way to «all day»',
      on?.from === '00:00' && on?.to === '00:00' && JSON.stringify(await look()) === '["true","hidden"]' && await shown(T('set.allDay').toLowerCase()), JSON.stringify([on, await look()]));
    await js(`document.querySelector('[name="statusWindows.1.allDay"]').click()`);
    await sleep(300);
    const off = (await sets()).at(-1)?.statusWindows?.[1];
    check('statusAllDay: pressed again, its hours come back, saved', off?.from === '19:00' && off?.to === '09:00' && JSON.stringify(await look()) === '["false","visible"]', JSON.stringify(off));
    await load('status', { settings: { statusWindows: [{ days: [0, 6], from: '00:00', to: '00:00', status: 'Offline' }] } });
    await unfold('set.statusSchedule');
    check('statusAllDay: a saved 00:00–00:00 opens as «All day»', (await js(`document.querySelector('[name="statusWindows.0.allDay"]')?.getAttribute('aria-pressed')`)) === 'true');
  },
  async statusRefused() {
    await load('status', { fail: ['settings:set'] });
    await unfold('set.statusSchedule');
    await js(`(e => { e.value = '13:13'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="statusWindows.0.from"]'))`);
    await sleep(3800); // the refusal, then a status refresh
    const [value, invalid] = await js(`(e => [e.value, e.getAttribute('aria-invalid')])(document.querySelector('[name="statusWindows.0.from"]'))`);
    check('statusRefused: a refused list stays as typed, marked', value === '13:13' && invalid === 'true', `${value} ${invalid}`);
    check('statusRefused: its fold stays open', await js(`document.querySelector('[name="statusWindows.0.from"]').checkVisibility()`));
  },
  async folds() {
    const vis = (sel: string) => js(`(e => !!e && e.checkVisibility())(document.querySelector(${JSON.stringify(sel)}))`);
    await load('status');
    check('folds: the schedule opens folded, its summary «вимкнено»', !(await vis('[name="statusWindows.0.from"]')) && await shown(T('set.off')));
    const head = () => js(`[...document.querySelector('[data-sec="status"] .fold-head').querySelectorAll('*')].map(e => JSON.stringify(e.getBoundingClientRect())).join()`);
    const folded = await head();
    await unfold('set.statusSchedule');
    check('folds: opening leaves its head as it was, the short note in it', folded === await head() && await shown(T('set.statusScheduleShort')));
    const open = await vis('[name="statusWindows.0.from"]');
    await sleep(3500); // a status refresh: a show round
    const kept = await vis('[name="statusWindows.0.from"]');
    await unfold('set.statusSchedule');
    check('folds: a click opens it, a refresh keeps it open, a click folds it', open && kept && !(await vis('[name="statusWindows.0.from"]')), JSON.stringify({ open, kept }));
    await load('status', { settings: { statusWindows: [{ days: [1], from: '12:00', to: '13:00', status: 'Away' }, { days: [1], from: '18:00', to: '09:00', status: 'Offline' }, { days: [1], from: '', to: '', status: '' }] } });
    check('folds: the summary counts the windows with a status', await shown(`2 ${T('win.few')}`));
    await load('replies');
    const empty = [await shown(T('set.quickDefault')), await shown(T('set.notSet'))];
    await load('replies', { settings: { quickReplies: 'Так\nНі\n\nДякую', tones: 'Олег: коротко', style: 'Коротко.' } });
    const full = [await shown(`3 ${T('phrase.few')}`), await shown(`1 ${T('person.one')}`), await shown(T('set.described'))];
    check('folds: replies, tones and style sum up their text', [...empty, ...full].every(Boolean), JSON.stringify({ empty, full }));
    await unfold('set.quick');
    await js(`__find(${JSON.stringify(T('set.sec.general'))}).click()`); await sleep(150);
    await js(`__find(${JSON.stringify(T('set.sec.replies'))}).click()`); await sleep(150);
    check('folds: a section opens with its folds folded', !(await vis('[name="quickReplies"]')));
  },
  async search() {
    const found = () => js(`[...document.querySelectorAll('.group > *')].filter(c => c.checkVisibility()).length`);
    await load();
    await type('find', 'Jira'); await sleep(200);
    const n = await found();
    check('search: matches from every section (names and notes), counted in the title', n >= 3 && await shown(T('set.jira')) && await shown(T('set.links'))
      && !(await shown(T('set.language'))) && (await js(`document.querySelector('h2')?.textContent`)) === T('set.found', { n }), String(n));
    await sleep(3500); // a status refresh re-renders rows
    check('search: a refresh keeps the filter', (await found()) === n && !(await shown(T('set.language'))));
    await type('find', 'щщщ'); await sleep(200);
    check('search: nothing found says so', await shown(T('set.notFound')) && (await found()) === 0);
    await type('find', T('set.models')); await sleep(200);
    const models = await shown(T('set.modelReplies')) && await shown(T('set.modelSummary'));
    await type('find', T('set.sec.remind')); await sleep(200);
    check('search: a group\'s heading finds its rows (Моделі, Нагадування)', models && (await found()) >= 2, String(models));
    await js(`__find(${JSON.stringify(T('set.sec.teams'))}).click()`); await sleep(200);
    check('search: a section clicked clears it', (await js(`document.querySelector('[name="find"]').value`)) === '' && (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.teams'));
    await load('notify', { status: { ready: false } });
    await type('find', T('set.triage').slice(0, 6)); await sleep(200);
    check('search: a row hidden for AI stays hidden', !(await shown(T('set.triage'))));
  },
  async searchSeen() { // review minors 2026-12-07: the search found text the user cannot see (a hidden note, the AI programs as
    // one row), and took ’ for another letter than '
    await load('ai');
    await type('find', 'не запускаються'); await sleep(200); // only in «Не використовувати ШІ»'s note, hidden while AI is on
    const hidden = !(await shown(T('set.aiOff'))) && await shown(T('set.notFound'));
    await type('find', 'Codex'); await sleep(200);
    const one = await shown('Codex') && !(await shown('Claude Code'));
    await load();
    await type('find', "зв'язок"); await sleep(200); // the keyboard's ', the text's ’
    const apostrophe = await shown(T('set.poorNetVideo'));
    check('searchSeen: no match in hidden text, one AI program a row, \' finds ’', hidden && one && apostrophe, JSON.stringify({ hidden, one, apostrophe }));
  },
  async searchKeys() {
    await load();
    await key('F', ['control']);
    check('searchKeys: Ctrl+F puts the cursor in the search', await js(`document.activeElement?.name === 'find'`));
    await type('find', 'Jira'); await sleep(150);
    await key('Escape');
    const cleared = await js(`document.querySelector('[name="find"]').value === ''`);
    check('searchKeys: Esc with text clears it, the settings stay', cleared && !(await calls()).some(c => c[0] === 'settings:close'));
    await key('Escape');
    check('searchKeys: Esc again closes', (await calls()).some(c => c[0] === 'settings:close'));
    await load();
    await type('jiraUrl', 'x'); await key('Escape');
    check('searchKeys: Esc in another field closes', (await calls()).some(c => c[0] === 'settings:close'));
  },
  async presenceDays() {
    await load('status');
    const [choice, days] = await js(`[document.querySelector('select[name="presence"]')?.value,
      [...document.querySelectorAll('[data-days="presenceDays"] [data-day]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.day).join('')]`);
    check('presenceDays: the presence row has its choice and Mon–Fri', choice === '' && days === '12345', `${choice} ${days}`);
    await js(`document.querySelector('[data-days="presenceDays"] [data-day="6"]').click()`);
    await sleep(300);
    check('presenceDays: Saturday ticked is saved', JSON.stringify((await sets()).at(-1)?.presenceDays) === '[1,2,3,4,5,6]', JSON.stringify(await sets()));
  },
  async poorNetVideo() {
    await load('calls');
    const on = await js(`document.querySelector('[name="poorNetVideo"]')?.checked`);
    check('poorNetVideo: the weak-connection switch is on, in Calls', on === true && await shown(T('set.poorNetVideo')), String(on));
  },
  async meetingCard() {
    await load('calls');
    const [on, after] = await js(`(e => [e?.checked, !!e && !!(document.querySelector('[name="poorNetVideo"]').compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)])(document.querySelector('section[data-sec="calls"] [name="meetingCard"]'))`);
    check('meetingCard: the meeting card switch is on, in Calls after the weak-connection one', on === true && after && await shown(T('set.meetingCard')), `${on} ${after}`);
  },
  async callKeys() {
    await load('teams');
    const row = (name: string) => `[...document.querySelectorAll('.row')].find(r => r.querySelector('.text')?.textContent.trim() === ${JSON.stringify(T(name))})`;
    const kbds = (name: string) => js(`[...${row(name)}.querySelectorAll('kbd')].map(k => k.textContent)`);
    const press = (name: string, init: KeyboardEventInit) => js(`(b => { b.click(); b.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...${JSON.stringify(init)} })); })(${row(name)}.querySelector('button'))`);
    const [mic, camera] = [await kbds('set.keyMic'), await kbds('set.keyCamera')];
    check('callKeys: the microphone and camera rows show Ctrl Alt M and Ctrl Alt O, the note says they are for calls',
      JSON.stringify([mic, camera]) === '[["Ctrl","Alt","M"],["Ctrl","Alt","O"]]' && await shown(T('set.keysNote')), JSON.stringify([mic, camera]));
    await press('set.keyMic', { code: 'KeyJ', ctrlKey: true, altKey: true });
    await sleep(300);
    await press('set.keyCamera', { code: 'Escape', key: 'Escape' });
    await press('set.keyCamera', { code: 'Backspace' });
    await sleep(300);
    const s = await sets(), closed = (await calls()).some(c => c[0] === 'settings:close');
    check('callKeys: a click and Ctrl+Alt+J saves it; Esc saves nothing and leaves the settings open; Backspace turns the key off',
      JSON.stringify(s) === JSON.stringify([{ micKey: 'Ctrl+Alt+J' }, { cameraKey: '' }]) && !closed, JSON.stringify({ s, closed }));
  },
};
});
