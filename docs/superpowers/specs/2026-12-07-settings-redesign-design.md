# Settings redesign — design

Chosen by the user 2026-12-07 from the mockups (canvas «Сорока — варианты окна настроек», artboard E on B's window):
«вариант Е не плох, особенно поиск настройки это удобно»; «сначала все сделаем и это пойдет в версию 0.34.2».

## Why

- The ✕ sits in the section's header and scrolls away with it; the ⚙ that opened the settings is under them, so a second
  click on it cannot close them.
- The one scroll bar is at the window's right edge, far from the 700 px column of settings: it reads as a scroll inside a
  scroll.
- «Загальне» became a catch-all of 11 rows (language and theme next to the status, the status schedule, a call setting,
  Jira and the test card). «Нагадування» has 2 rows. The two model choices sit in two sections under the same name
  «Модель». About 45 settings, and the calls wave adds more.

## What changes

### 1. The window: ⚙ stays (mockup B)

- The settings layer starts under the title bar: Teams' header (or Soroka's strip) stays in sight with ▤ and ⚙; ⚙ shows
  pressed while they are open and closes them (it already toggles: `ACTIONS.settings`). The ✕ goes. Esc closes as before.
- A press anywhere else in Teams' header while the settings are open closes them first: Teams' search or menus would
  otherwise open under the layer. ▤ included: it closes the settings and opens the panel as usual.
- The settings page no longer draws the window's drag band (its top is under the header now). Windows' — ☐ ✕ keep the
  header's colours while the settings are open.
- The first-run guide, the same layer with its own page (web/guide), is unchanged: it still covers the whole window.

### 2. One scroll, by the column

The right part (section title and groups) is one scroll area as wide as the column; its bar sits by the settings. The
wheel over the empty part to its right scrolls it too. The left menu stays put.

### 3. Sections and groups

Eight sections; inside a section, rows in groups, each group a card with a small heading (none for the first one).

| Section (id) | Groups and rows |
|---|---|
| Загальне (`general`) | — Мова, Тема, Запускати під час входу · **Jira**: адреса, токен |
| Статус (`status`, new) | — Статус у Teams (with its days), Статус за розкладом |
| Сповіщення (`notify`) | intro note as now · — Показати тестове · **Від кого**: Лише від, Не сповіщати від, Усі повідомлення з груп, Згадки в каналах (activity), Ключові слова · **Коли**: Тихі години, Тихо при «Не турбувати», Поверх програм на весь екран · **Нагадування**: Особисте без відповіді, Моє питання без відповіді · **ШІ**: ШІ відбирає |
| Дзвінки (`calls`, new) | — Слабкий інтернет у дзвінку |
| Відповіді (`replies`) | — Що робити, Готові відповіді · **Як пише ШІ**: Ваш стиль, Тон для окремих людей, Позначка 🤖 |
| Підсумки (`summary`) | — Дайджест дня, Підсумок у фоні |
| ШІ (`ai`) | — Не використовувати ШІ, the AI programs · **Моделі**: для відповідей, для підсумків, Оновити · **Агент**: агент, папка, питати папку, зберігати файли · **Інше**: Чат у браузері, Не в ШІ |
| Teams і клавіші (`teams`) | **Teams**: стан, самоперевірка, Меню Office, Посилання · **Клавіші**: the keys as now |

- `remind` goes; `?at=ai` (the guide's «how to connect») keeps working.
- A group whose rows are all hidden (no ready AI, or «Не використовувати ШІ») hides with its heading.
- The two model rows get their own names, «Для відповідей» and «Для підсумків» (both were «Модель»).

### 4. Folded rows

Four rows that hold an editor rather than one field show as one line — name, short note, a summary of the value, a
chevron — and unfold in place on a click, Enter or Space; again folds. Each section opens with them folded.

| Row | Summary |
|---|---|
| Статус за розкладом | the windows with a status, «3 вікна»; none: «вимкнено» |
| Готові відповіді | the phrases, «5 фраз»; empty: «стандартні» |
| Ваш стиль | «описано» / «не задано» |
| Тон для окремих людей | the lines, «2 людини»; empty: «не задано» |

Counts by the language's plural rules (uk/ru one, few, many; en one, other).

### 5. Search

- A field at the top of the left menu, «Знайти налаштування»; Ctrl+F puts the cursor in it.
- Typing filters by row names and notes across all sections at once: the right shows «Знайдено: N» and the matching rows
  under their section's name and group headings; nothing: «Нічого не знайдено». Hidden rows stay hidden.
- Clearing the field, or a section clicked in the menu, returns to the section. Esc in a field with text clears it; in an
  empty one it closes the settings as anywhere else.
- A folded row matches by its name and note; the editor inside is not searched.

## Non-goals

- No new settings; what each setting does and how it is saved stays (settings.json unchanged, no migration).
- The keys stay rows, the quiet hours stay inline; no icons in the menu.
- No change to the guide, the panel or the strip beyond the header press of §1.

## Constraints

- Texts in uk, en and ru; no emoji added.
- The page's UI tests follow: the ✕ test goes; new ones for the search (filters, counts, clears, Esc), a fold (opens,
  closes, its summary), a group hiding without AI, the reminders under «Сповіщення».
- Visual changes: pictures before the commit. Commits on the user's ok, one per change; the version is the user's.

## Approaches considered

Windows (mockups A–D): A, a sticky header with ✕ (⚙ stays covered); B, ⚙ stays and toggles (chosen); C, «← До Teams» at
the top of the menu; D, a centred dialog over dimmed Teams (too small for ~45 settings). Structure: E (chosen) over the
current seven sections; the search was flagged as the costliest part and kept by the user's choice.

## Left to the builder

Spacing and heading styles as in the mockup; how the header press reaches the app (the page's Teams-header watcher is
the natural place); how the search walks the rows.
