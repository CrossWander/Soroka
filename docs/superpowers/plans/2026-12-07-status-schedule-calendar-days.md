# Status schedule by calendar days Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A status window's days are calendar days (a window past midnight is each ticked day's morning and evening), the window in force is set by the computer's clock however late, and its end is rounded to the nearest half hour.

**Architecture:** all of it in the pure `src/schedule.ts` (`piece`, `due`, a new `slotEnd`); `src/presence.ts` passes the rounded end to `setStatusUntil`; the settings note says how a window past midnight reads.

**Tech Stack:** Electron 45, TypeScript 7, vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-07-status-schedule-calendar-days-design.md`

## Global Constraints

- `src/schedule.ts` stays pure (type imports only).
- Texts in uk, en, ru (`src/i18n.ts`); English for code, comments and commits; no Co-Authored-By; version bumps are the user's.
- Never steal focus; the status menu never opens while the user has Soroka's Teams window shown and in use.
- Never log the e-mail or names; status lines log the status and times only.
- Tasks end staged; commits only after the user's ok, by path (`git commit -m "…" -- <files>`); a picture before a visual commit.
- Live runs only with the user's ok, never during a call; anything changed for a test is put back.

## Review Focus

1. A window `from > to` on a day not ticked: neither its morning nor its evening — test `calendar days`.
2. The morning piece's key differs from the evening piece's of the day before, and from today's evening — test `calendar days`.
3. `slotEnd` at the half-hour boundaries (:15, :45) and past 23:45 (midnight, «Today») — test `slotEnd`.
4. A piece whose rounded end is within a minute is never due (Teams would disable that slot and the panel would pick the next) — test `due`.
5. Midnight: the evening piece's end is the next day's 00:00, which `statusPage` sets as «Today» — test `slotEnd`, live Task 3.

---

### Task 1: Calendar days, the clock, the nearest half hour (`src/schedule.ts`)

**Files:**
- Modify: `src/schedule.ts` (`piece`, `due`, new `slotEnd`; the comments over them)
- Test: `test/schedule.test.ts`

**Interfaces:**
- Produces: `export const slotEnd = (end: Date): Date` — the nearest half hour (ties up), local time.
- Changes: `due(p, now, done, hands)` — `!done.includes(p.key) && now < slotEnd(p.end).getTime() - 60_000 && (!hands.inUse || (!hands.focused && hands.idle))`; `hands.idle` no longer lets a late piece through, it only tells "shown but left".
- `statusWindow`, `holdNudge`, `Piece` keep their signatures.

- [ ] **Step 1: The failing tests** — in `test/schedule.test.ts`:
  - replace `days: a window belongs to the day it starts` with `calendar days: a window past midnight is each ticked day's morning and evening` (LIST: Mon–Fri 19:00–09:00):
    - Fri 20:00 → `[Fri 19:00, Sat 00:00)`; Fri 08:00 → `[Fri 00:00, Fri 09:00)`; Mon 01:00 (d = 7) → `[Mon 00:00, Mon 09:00)`;
    - Sat 01:00 → `null`; Sat 19:30 → `null`; Fri 12:00 → `null`;
    - keys: Fri 08:00's ≠ Fri 20:00's; Fri 20:30's = Fri 20:00's; Fri 08:00's is `'19:00-09:00 Offline|2026-12-04 00:00'`;
  - `a whole day: from === to`: the Saturday cases stay; `nine` (Fri 09:00–09:00) → Fri 08:59 is `[Fri 00:00, Sat 00:00)`, Sat 08:59 → `null`;
  - new `slotEnd: the nearest half hour`: 09:01 → 09:00; 14:10 → 14:00; 14:15 → 14:30; 14:20 → 14:30; 13:00 → 13:00; 23:50 → next day 00:00; 23:44 → 23:30;
  - `due` replaced: `due: by the clock however late; never under the hands; once; never within a minute of the rounded end`:
    - lunch 13:00–14:00: at 13:05 and at 13:40 with `working` → true (the late rule is gone);
    - the hands cases as today (in Teams' window focused → false; shown and not idle → false; shown, not focused, idle → true);
    - with its key in `done` → false;
    - at 13:58 → true; at 13:59:30 → false; at 14:00 → false;
    - an evening piece 19:00–24:00 at 23:58 → true (midnight, «Today»), at 23:59:30 → false.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/schedule.test.ts`
Expected: FAIL — `calendar days` (Monday 01:00 is null today), `slotEnd` not exported, `due` at 13:40 false.

- [ ] **Step 3: Implement** — `piece(w, now)`: today ticked (`days.includes(now.getDay())`), else null; `from === to` → `[today 00:00, tomorrow 00:00)`; `from < to` → `[from, to)` when `from <= t < to`; `from > to` → `[today 00:00, to)` when `t < to`, `[from, tomorrow 00:00)` when `t >= from`. The key as today, from the piece's start. `slotEnd`: minutes since midnight rounded to the nearest 30 (`Math.round(m / 30) * 30`, half up), from the end's own day's midnight. `due` as in Interfaces. The header and the comments over `piece` and `due` say the calendar days and the clock; the «switched on at 08:40» example goes.

- [ ] **Step 4: Run them**

Run: `npx vitest run test/schedule.test.ts && npx tsc --noEmit -p .`
Expected: PASS; tsc silent.

- [ ] **Step 5: Stage** `src/schedule.ts test/schedule.test.ts`.

### Task 2: The rounded end to Teams, the note in settings

**Files:**
- Modify: `src/presence.ts` (`scheduled`: `setStatusUntil(p.status, slotEnd(p.end))`, the log's time from it; the header comment)
- Modify: `src/i18n.ts` (`set.statusScheduleNote`, uk/en/ru)

**Interfaces:**
- Consumes: `slotEnd` (Task 1).

- [ ] **Step 1: Implement** — `scheduled()` sets `slotEnd(p.end)` and logs `status: <status> until <HH:MM of it>` (`00:00` for «Today»). The header comment of `presence.ts`: calendar days, by the clock, the nearest half hour. `set.statusScheduleNote`, the sentences on the half hour and on midnight replaced, exactly:
  - uk: `Кінець Teams бере з кроком пів години, найближчий (09:01 → 09:00, 14:20 → 14:30). Проміжок через північ («18:00–09:00») — це ранок до 09:00 і вечір від 18:00 кожного позначеного дня. Сорока звіряє день і час із комп’ютером: увімкнули посеред проміжку — статус ставиться одразу.`
  - en: `Teams takes the end in half hours, the nearest (09:01 → 09:00, 14:20 → 14:30). Hours past midnight (18:00–09:00) are the morning until 09:00 and the evening from 18:00 of each ticked day. Soroka goes by the computer's day and time: switched on inside the hours, the status is set at once.`
  - ru: `Конец Teams берёт с шагом полчаса, ближайший (09:01 → 09:00, 14:20 → 14:30). Промежуток через полночь («18:00–09:00») — это утро до 09:00 и вечер с 18:00 каждого отмеченного дня. Сорока сверяет день и время с компьютером: включили посреди промежутка — статус ставится сразу.`

- [ ] **Step 2: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: all pass; emit-check `0 problems`, N unchanged (nothing new runs in Teams' page).

- [ ] **Step 3: The picture** — `npx electron test/ui/shots.cjs settings dist/ui/settings/index.html <scratchpad>/look/after/settings`; the note opened (ⓘ of «Статус за розкладом») in light and dark, shown to the user.

- [ ] **Step 4: Stage** `src/presence.ts src/i18n.ts`; on the user's ok, one commit for both tasks: `git commit -m "Status schedule by calendar days: a window past midnight is each ticked day's morning and evening, set by the computer's clock however late, its end at the nearest half hour" -- src/schedule.ts test/schedule.test.ts src/presence.ts src/i18n.ts`.

### Task 3: Install and live

**Files:** none (the user's `settings.json` once, while Soroka is closed).

- [ ] **Step 1:** `npm run dist`; with the user's ok they quit Soroka from the tray; while it is closed `«Нд»` (0) leaves the 18:01–09:01 window in `%APPDATA%\Soroka\settings.json` (it was added 2026-12-07 under the old reading); install silently, start.
Expected: `sign-in cookies kept:` > 0; `teams status: …`.

- [ ] **Step 2: Live**, the log read after each: the evening 18:01 → `status: Offline until 00:00` (Teams' «Today»), Teams shows «Не в мережі»; the next morning, the computer on before 09:00 → `status: Offline until 09:00`, then at 09:00 Teams brings «Доступний» back by itself (`teams status:` lines); the lunch 12:00 → `status: Away until 13:00`. Each told to the user; a wrong one is a finding before any release.
