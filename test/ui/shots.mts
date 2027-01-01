// electron test/ui/shots.mts <page> <page.html> <outDir>: the page's states, light and dark, as PNGs named
// <theme>-<width>-<state>.png, to put an old page next to its new one (compare.mts). Animations stopped, so a spinner draws
// the same each time. Offscreen: nothing is shown on screen; one window for all (a second one's first load failed here).
// A page not listed below brings its own spec in test/ui/<page>.shots.mts: export default { widths, height, ready, states } satisfies Spec.
import { app, BrowserWindow, nativeTheme } from 'electron';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { lit } from './lib.mts';
import * as stub from './stub-main.mts';
import fixture from './fixture.json' with { type: 'json' };
const magpie = (createRequire(import.meta.url)(path.join(import.meta.dirname, '..', '..', 'dist', 'icon.js')) as { magpiePicture(): string }).magpiePicture(); // as main gives it

// A page's shots: the window's widths and height, ready a page expression true once it is filled, and its states: query more
// of the address, over the stand-in's overrides (stub-preload.cts), act page code run once it is ready.
export interface Spec {
  widths: number[];
  height: number;
  ready: string;
  states: Record<string, { query?: Record<string, string>; over?: Record<string, unknown>; act?: string }>;
}

const WORK = { id: 7, kind: 'exchange', name: 'Робоча', url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', host: 'mail.example.test', server: '', page: true, letters: true, calendar: true, link: false, linkBad: false, linkAway: 0, bad: false };
const GMAIL = { ...WORK, id: 8, kind: 'gmail', name: 'Gmail', url: '', user: 'olena.pryklad@gmail.example', host: 'imap.gmail.com', calendar: false };
const LINKED = { ...GMAIL, calendar: true, link: true }, ALONE = { ...LINKED, id: 9, kind: 'imap', name: 'example.com', user: 'olena@example.com', host: 'example.com', page: false, letters: false };
// the settings' form of a mailbox: the kind pressed, fields filled, saved; refused: the text in place of the stand-in's
const mailForm = (kind: string, fields: Record<string, string> = {}, refused = '') => `(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('.madd')?.click(); await wait(50);
  [...document.querySelectorAll('.kinds button')].find(b => b.textContent === ${lit(kind)}).click(); await wait(50);
  for (const [id, text] of Object.entries(${lit(fields)})) { const f = document.getElementById(id); f.value = text; f.dispatchEvent(new Event('input')); await wait(20); }
  if (${lit(refused)}) { document.getElementById('mailSave').click(); await wait(200); document.querySelector('.mform [role=alert]').textContent = ${lit(refused)}; } document.activeElement.blur(); })()`;
const PANEL = `!!document.querySelector('[role="tablist"]')`;
// a summary's lines, each with its messages: [who, the day (0 today), the time]
type Line = [string, ...[string | undefined, number, string][]];
const sourced = (lines: Line[]) => {
  let text = '';
  const refs = lines.flatMap(([line, ...from], i) => {
    text += `${i ? '\n' : ''}${line}`;
    return from.map(([who, day, time]) => ({ at: text.length, chat: 'c1', who, mid: String(day ? new Date(`2026-12-${String(day).padStart(2, '0')}T${time}`).getTime() : new Date(`${new Date().toDateString()} ${time}`).getTime()) }));
  });
  return { text, refs, count: 42, from: '01.12, 09:00' };
};
const SOURCED: Line[] = [['Головне'], ['• Каса 3 не проводить повернення: пропадає зв’язок із терміналом.', ['Олена Приклад', 0, '09:12']], ['• Поки що повертають через касу 1.', ['Зразок Іван Петрович', 0, '09:40']], [''],
  ['Вирішили'], ['• Оновлення ставимо в п’ятницю після 21:00, щоб не зупиняти продажі.', ['Ірина Взірець', 0, '11:05'], ['Марко Тест', 0, '11:07']], ['• Ліміт повернень без чека лишаємо; причину не назвали.', ['Ірина Взірець', 3, '16:20']], [''],
  ['Чекають від мене'], ['• Перевірити DEMO-12; я обіцяв глянути ввечері.', ['Найдовшеім’ядоперевірки Приклад', 0, '14:32'], ['', 0, '14:50']]];
const ANSWER: Line[] = [['Оновлення ставлять у п’ятницю після 21:00.', ['Ірина Взірець', 0, '11:05']], [''], ['Марко вже переніс його в календарі.', ['Марко Тест', 3, '11:07']]];
const FOUND: Line[] = [['Вирішили у «Команда каси»: повернення без чека приймаємо до 1000 грн, більше тільки з керівником зміни. Причина: довго шукати чек у пікові години.', ['Ірина Зразок', 24, '16:20'], ['Марко Тест', 24, '16:31']], [''],
  ['Раніше, у каналі «Команда · Загальний», домовлялися про 500 грн; це рішення змінили.', ['Олена Приклад', 11, '10:05']]];
const ALL = `(s => { s.value = '?'; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))`;
// a channel's summary: its open questions wait since days counted back from now
const CH = '19:ch@thread.tacv2', CHANNELS = [...fixture.chats, { id: CH, title: 'Команда · Загальний', type: 'channel' }, { id: '19:k@thread.tacv2', title: 'Команда · Кадри', type: 'channel' }];
const waiting = (r: ReturnType<typeof sourced>, days: number[]) => ({ ...r, count: 63, from: '19.12', posts: { read: 14, of: 14, cut: 0 },
  refs: r.refs.map((x, i) => { const wait = days[i - r.refs.length + days.length]; return { ...x, chat: CH, post: x.mid, ...(wait ? { wait, mid: String(new Date().setHours(10, 5, 0, 0) - wait * 86_400_000) } : {}) }; }) });
const CHANNEL: Line[] = [['Головне'], ['• Чек повернення не друкувався на касах 3 і 7: винен новий драйвер, його відкотили всюди, крім магазину 12.', ['Марко Тест', 21, '09:40'], ['Марко Тест', 22, '11:00']], [''],
  ['Вирішили'], ['• Реліз 2.91 переносять на понеділок, 28.12: не встигли перевірити оплату частинами.', ['Ірина Взірець', 23, '14:00']], [''],
  ['Чекають від мене'], ['• Перевірити сценарій із кредитом до п’ятниці; я пообіцяв.', ['Ірина Взірець', 23, '14:00'], ['', 23, '14:30']], [''],
  ['Відкриті питання'], ['• Хто тепер відповідає за інструкцію для касирів? Стара з літа.', ['Ірина Взірець', 4, '10:05']], ['• Чи замінять сканери в 5-му магазині до свят?', ['Марко Тест', 14, '17:20']], ['• Хто дасть Марку доступ до магазину 12?', ['Олена Приклад', 24, '16:00']]];
const PLAIN: Line[] = [['Чекають від мене'], ['• Олена Приклад 25.12, 14:32: Глянеш DEMO-12 до п’ятниці?', [undefined, 0, '14:32']], ['• Марко Тест 25.12, 15:10: А магазини хто попередить?', [undefined, 0, '15:10']]];
const DEC = `(s => { s.value = '='; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))`;
// cards of what Soroka looked into by itself (src/drafts.ts takeLines), under a channel's post
const looked = (...own: { text: string; took: string[]; last?: string }[]) => own.map((d, i) => ({ n: String(i + 1), chatId: '19:ch@thread.tacv2', post: '1766000000000', kind: 'request', from: 'ai', project: 'Claude', status: 'pending', at: 1,
  note: '', title: 'Команда · Загальний', to: 'Команда · Загальний · відповідь у гілку', last: 'Олена Приклад: Чому в чеку повернення ціна 0 грн?', take: {}, ...d }));
const TAKES = [{ id: '19:all@thread.tacv2', title: 'Команда · Загальний' }, { id: '19:code@thread.tacv2', title: 'Команда · Питання до коду', does: 'own', perDay: 20 },
  { id: '19:project@thread.v2', title: 'Команда проєкту', does: 'mark', wait: 120 }, { id: '19:me_olena@unq.gbl.spaces', title: 'Олена Приклад' }];
const TAKEN = Object.fromEntries([1, 4, 0, 6].map((n, i) => [TAKES[i]!.id, n]).filter(([, n]) => n));
const PAGES: Record<string, Spec> = {
  settings: { widths: [1000, 600], height: 1500, ready: `document.documentElement.classList.contains('ready')`,
    states: { ...Object.fromEntries(['general', 'status', 'notify', 'calls', 'mail', 'replies', 'summary', 'ai', 'teams'].map(at => [at, { query: { at } }])),
      triage: { query: { at: 'ai' }, over: { settings: { triage: true }, status: { triage: { day: 'Fri Dec 04 2026', judged: 50, marked: 34, answered: 2 } } } },
      workStyle: { query: { at: 'replies' }, over: { settings: { style: '- Пише коротко, на «ти».', workStyle: '- Спершу причина одним реченням, потім що зробити.\n- Коротко: 1–3 речення, без вступу.\n- На «ви», спокійно й по суті.\n- Якщо чогось не перевірив, прямо про це каже.' } },
        act: `document.getElementById('workStyle').closest('.fold').querySelector('.fold-head').click()` },
      taken: { query: { at: 'replies' }, over: { settings: { takenText: '💪 Беру, до вечора відпишу' } }, act: `document.querySelector('.taken .fold-head').click()` },
      accessOff: { query: { at: 'ai' }, over: { answers: { 'access:state': { claude: null, codex: null } } } },
      takesFolder: { query: { at: 'ai' }, act: `document.getElementById('takeFolder').scrollIntoView({ block: 'center' })` },
      takesOff: { query: { at: 'ai' }, over: { settings: { projectDir: 'C:\\Projects' } }, act: `document.getElementById('takeAdd').scrollIntoView({ block: 'center' })` },
      // the list: a channel with a card alone, one answered by itself, a group chat taken by itself, a person; and the question before more is turned on
      takes: { query: { at: 'ai' }, over: { settings: { projectDir: 'C:\\Projects', takeChannels: TAKES, takePerDay: '50' }, status: { takes: TAKEN } }, act: `document.getElementById('takeAdd').scrollIntoView({ block: 'center' })` },
      takesAsk: { query: { at: 'ai' }, over: { settings: { projectDir: 'C:\\Projects', takeChannels: TAKES, takePerDay: '50' }, status: { takes: TAKEN } }, act: `(e => { e.value = 'own'; e.dispatchEvent(new Event('change', { bubbles: true })); e.scrollIntoView({ block: 'center' }); })(document.querySelector('.row.place .ctl select'))` },
      accessOn: { query: { at: 'ai' }, over: { settings: { agentAccess: true }, answers: { 'access:state': { claude: '', codex: '' } } } },
      accessError: { query: { at: 'ai' }, over: { settings: { agentAccess: true }, answers: { 'access:state': { claude: '', codex: 'config.toml is locked' } } } },
      // the mailboxes (rows/MailLogin.vue): one, two, one more being added, one changed, one refused; none is the section's own state
      mailOne: { query: { at: 'mail' }, over: { mail: [WORK] } }, mailTwo: { query: { at: 'mail' }, over: { mail: [WORK, GMAIL] } }, mailBad: { query: { at: 'mail' }, over: { mail: [WORK, { ...GMAIL, bad: true }] } },
      mailAdd: { query: { at: 'mail' }, over: { mail: [WORK] }, act: `document.querySelector('.madd').click()` },
      mailAway: { query: { at: 'mail' }, over: { mail: [{ ...WORK, away: new Date(2026, 0, 5, 18, 5).getTime() }, GMAIL] } },
      mailGmail: { query: { at: 'mail' }, over: { mail: [WORK] }, act: mailForm('Gmail') },
      mailGmailNo: { query: { at: 'mail' }, over: { mail: [WORK], fail: ['mail:loginSet'] }, act: mailForm('Gmail', { mailUser: 'olena.pryklad@gmail.com', mailPassword: '1234567890' }, stub.T('set.mailRefusedGmail')) },
      mailOther: { query: { at: 'mail' }, over: { mail: [WORK] }, act: mailForm(stub.T('set.mailKindOther')) },
      mailOtherFilled: { query: { at: 'mail' }, over: { mail: [WORK, GMAIL] }, act: mailForm(stub.T('set.mailKindOther'), { mailUser: 'olena@ukr.net', mailPassword: '1234567890' }) },
      // a calendar by its link: added to a saved Gmail, both parts refused, connected, its address dead, alone
      mailIcal: { query: { at: 'mail' }, over: { mail: [WORK, GMAIL] }, act: `document.querySelectorAll('.mbox [data-edit]')[1].click()` },
      mailIcalNo: { query: { at: 'mail' }, over: { mail: [WORK], fail: ['mail:loginSet'] }, act: mailForm('Gmail', { mailUser: 'olena.pryklad@gmail.com', mailPassword: '1234567890', mailIcal: 'https://calendar.example.test/embed' }, `${stub.T('set.mailRefusedGmail')}\n${stub.T('set.mailIcalPage')}`) },
      mailIcalEdit: { query: { at: 'mail' }, over: { mail: [WORK, LINKED] }, act: `document.querySelectorAll('.mbox [data-edit]')[1].click()` },
      mailIcalGone: { query: { at: 'mail' }, over: { mail: [WORK, { ...LINKED, linkBad: true }, ALONE] } },
      mailEdit: { query: { at: 'mail' }, over: { mail: [WORK, GMAIL], fail: ['mail:loginSet'] }, act: `document.querySelector('.mbox button').click(); setTimeout(() => { const p = document.getElementById('mailPassword'); p.value = 'x'; p.dispatchEvent(new Event('input')); document.getElementById('mailSave').click(); }, 100); setTimeout(() => { document.querySelector('.mform [role=alert]').textContent = ${lit(stub.T('set.mailRefused'))}; }, 400)` } } },
  drafts: { widths: [360], height: 1100, ready: PANEL, states: {
    list: {}, post: { over: { drafts: [[undefined, 'Олена Приклад: Каса 3 — Повернення не йде, пише «немає зв’язку»'], ['про повернення', 'Іван Зразок: Хто дивиться звіт за листопад?']].map(([note, last], i) => ({ ...fixture.drafts[0], n: String(i + 1),
      chatId: '19:ch@thread.tacv2', post: '1766000000000', kind: 'request', from: 'ai', project: 'soroka', msgs: undefined, variants: undefined, title: 'Команда · Загальний', to: 'Команда · Загальний · відповідь у гілку', note, last, text: 'Дивлюсь, відпишу до 15:00' })) } },
    ask: { over: { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, ask: { project: 'soroka', question: 'Коли реліз?', at: 1 }, from: 'ai', kind: 'request', last: '', note: 'Агент з soroka питає · Олена Приклад', text: 'Олено, коли плануєте реліз 2.4? Мені треба знати, чи встигаю з міграцією.' } : d)) } }, marked: { over: { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, triage: { day: 'Fri Dec 04 2026', answer: false } } : d)) } },empty: { over: { drafts: [] }, query: { magpie } }, dot: { over: { badge: { red: 0, dot: true } } },
    files: { over: { drafts: [{ n: '1', chatId: 'c1', title: 'Олена Приклад', to: 'Особистий чат: Олена Приклад', note: 'лог за вчора', kind: 'request', from: 'ai', project: 'soroka', direct: true, agent: 'c:\\kasa', status: 'pending', at: 1, last: '', text: 'Ось лог каси за вчора, помилка о 14:20',
      files: [{ path: 'C:\\Projects\\kasa\\logs\\каса-300-2026-12-26.log', size: 12_800, at: 1 }, { path: 'C:\\Projects\\kasa\\чеки.xlsx', size: 3_250_000, at: 1 }] }] } },
    quoted: { over: { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, kind: 'request', from: 'ai', project: 'soroka', last: '', text: 'О третій, після прогону на касі 300.',
      quote: { id: String(new Date().setHours(10, 5, 0, 0)), from: '8:orgid:1', who: 'Олена Приклад', text: 'Коли реліз? І чи встигнемо ще раз прогнати повернення без чека, якщо касири зможуть тільки після обіду?' } } : d)) } }, // over the field, the message it answers
    taken: { over: { drafts: looked({ text: 'У чеку стара ціна: він створений ще до зміни цін, а повернення бере суму саме з чека. Новий чек порахує правильно.', took: ['Дивився: kasa/returns/price.ts:42 (master)'] },
      { text: 'Додам: те саме буде й у чеках, створених 28.12 до обіду, їх теж треба створити заново.', took: [stub.T('take.adds'), 'Уже відповіли: Марко Тест (10:12)', 'Дивився: kasa/returns/price.ts:42, kasa/checks/create.ts:118 (master)', 'Не бачив картинок: 1'] }) } },
    // one that did not go by itself; no answer in the code
    takenHeld: { over: { drafts: looked({ text: 'Так, завтра до обіду виправимо.', took: ['👀 «Взяв у роботу» написано о 10:07', 'Дивився: kasa/returns/price.ts:42 (master)', stub.T('take.promise')] },
      { text: '', last: 'Петро Тест: Каса 3 не бачить термінал після оновлення', took: [stub.T('take.none'), '👀 «Взяв у роботу» написано о 14:21, відповідь за вами'] }) } },
    sending: { over: { drafts: fixture.drafts.map(d => (d.n === '1' ? { ...d, sending: true } : d)) } }, // going out (web/shared/Sending.vue), the others as they are
    framed: { act: `__stub.emit('frame', { top: 48, right: 138 })` }, aiOff: { over: { status: { aiOff: true, quick: ['Дякую!', 'Гляну пізніше'] } } } } },
  summary: { widths: [360], height: 900, ready: PANEL, states: {
    idle: {}, several: { act: `(s => { s.value = '+'; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))` },
    result: { over: { preset: { chatId: 'c1', result: fixture.summary } } },
    // the points with their messages (Cited.vue): a long name, two at a point, another day; an answer; without AI
    sources: { over: { preset: { chatId: 'c1', result: sourced(SOURCED) } } }, sourcesPlain: { over: { preset: { chatId: 'c1', result: sourced(PLAIN) } } },
    sourcesTalk: { over: { preset: { chatId: 'c1', period: 'q', history: [{ q: 'Коли ставлять оновлення?', a: sourced(ANSWER).text, refs: sourced(ANSWER).refs }] } } },
    talk: { over: { preset: { chatId: 'c1', period: 'q', history: [{ q: 'Що чекають від мене?', a: fixture.answer }] } } },
    calm: { over: { preset: { chatId: '!', result: { text: stub.T('sum.noneMissed'), count: 0, from: '' } } }, query: { magpie } },
    noAi: { over: { status: { ready: false } } }, framed: { act: `__stub.emit('frame', { top: 48, right: 138 })` },
    nest: { over: { answers: { 'summary:nest': fixture.nest }, preset: { chatId: '#' } } }, nestNone: { over: { answers: { 'summary:nest': null }, preset: { chatId: '#' } } },
    // over all the chats and channels: before, answered (asked in the page, the status line says what was found), without AI
    all: { act: ALL }, allNoAi: { over: { status: { ready: false } }, act: ALL },
    allAnswer: { over: { summary: { ...sourced(FOUND), found: { talks: 9, read: 9, chats: 4, channels: 1, words: 'повернен / возврат, чек', skipped: 0 } } }, act: `(async () => { ${ALL}; const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(50);
      const q = document.getElementById('question'); q.value = 'Де ми вирішили про повернення без чека?'; q.dispatchEvent(new Event('input')); await wait(20); document.getElementById('ask').click(); await wait(1300); })()` },
    channel: { over: { chats: CHANNELS }, act: `(s => { s.value = '${CH}'; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))` },
    channelDone: { over: { chats: CHANNELS, preset: { chatId: CH, result: waiting(sourced(CHANNEL), [22, 12, 1]) } } },
    // the decisions of the summaries: the list, one with its ✕ (it is there under the mouse, or by Tab: neither is here); found; none yet
    decisions: { over: { answers: { 'decisions:get': fixture.decisions } }, act: `${DEC}; setTimeout(() => { document.querySelector('.dec .x').style.opacity = 1; }, 100)` }, decNone: { over: { answers: { 'decisions:get': [] } }, act: DEC },
    decFound: { over: { answers: { 'decisions:get': fixture.decisions } }, act: `${DEC}; setTimeout(() => { const f = document.getElementById('find'); f.value = 'без чек'; f.dispatchEvent(new Event('input')); }, 100)` },
    code: { over: { preset: { chatId: 'c1', period: 'q', history: [{ q: 'Де рахується підсумок звіту?', a: 'У src/report/total.ts:42: сума береться з рядків звіту без повернень; повернення віднімаються в src/report/returns.ts:17.' }], resume: '0b1c2d3e-0000-4000-8000-000000000001' } }, act: "document.querySelector('#code').click()" } } },
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const [name, page, out] = process.argv.slice(2);
const own = path.join(import.meta.dirname, `${name}.shots.mts`);
const spec: Spec | undefined = PAGES[name] ?? (fs.existsSync(own) ? (await import(`./${name}.shots.mts`)).default : undefined);
app.whenReady().then(async () => {
  if (!spec) throw new Error(`a page: ${Object.keys(PAGES).join(', ')}, or one with test/ui/<page>.shots.mts`);
  fs.mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ show: false, width: spec.widths[0], height: spec.height, useContentSize: true, webPreferences: { offscreen: true, preload: stub.preload } });
  let n = 0;
  for (const theme of ['light', 'dark'] as const) {
    nativeTheme.themeSource = theme;
    for (const width of spec.widths) {
      win.setContentSize(width, spec.height);
      for (const [state, { query = {}, over, act }] of Object.entries(spec.states)) {
        await win.loadFile(path.resolve(page), { query: { ...query, n: String(++n) }, hash: over ? encodeURIComponent(JSON.stringify(over)) : '' });
        await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }');
        for (let i = 0; i < 40 && !(await win.webContents.executeJavaScript(spec.ready)); i++) await sleep(100);
        if (act) await win.webContents.executeJavaScript(act.startsWith('(async') ? act : `${act}; 0`); // an async one to its end
        await sleep(600); // the fade-in, the first status answer, the stand-in's answers
        fs.writeFileSync(path.join(out, `${theme}-${width}-${state}.png`), (await win.webContents.capturePage()).toPNG());
      }
    }
  }
  console.log('shots:', fs.readdirSync(out).filter(f => f.endsWith('.png')).length);
  app.quit();
}).catch(e => { console.error(e); app.exit(1); });
