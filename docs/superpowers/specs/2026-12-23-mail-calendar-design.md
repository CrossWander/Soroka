# The mail's calendar: a month beside the letters — design

**Asked 2026-12-23:** «а мы можем смотреть календарь в том окне почты? типа как вкладка дополнительная и видно в какой день и
когда, можно по нажатию на день раскрывать встречи». Of the two pictures: «делай месяц с точками». Then: «если встреч будет
больше чем 3 как тогда будет выглядеть?» — item 3 below.

## Why

The meetings are in the work mail's calendar, not in Teams'. Soroka reminds of each 15 minutes ahead, but what the day or the
week looks like is seen only on the mail's site. Success: ✉, «Календар», and today's meetings are there at once, any other day
one click away. Failure, even if it works: an empty day shown where the calendar was simply not read.

## What exists (built on, not rebuilt)

- `src/mail.ts`: `ask()` sends one signed request at a time; `readMail()` keeps the meetings of today and the week after,
  with their join links, in a file for the reminders.
- `src/ews.ts`: `calendarRequest(from, to)`, `parseMeetings()`; `src/meetingsDue.ts`: which meetings do not count.
- `web/notices`, `web/shared/PanelHead.vue`: the 360 px panel page behind ✉ and the head with tabs the replies have.

## The change

1. **Two tabs in the mail's panel:** «Пошта» and «Календар». ✉ always opens «Пошта». The words «3 непрочитані» in the head
   become a red number on the «Пошта» tab: beside Windows' buttons there is no room for both (a screen reader still hears them).
2. **The month:** ‹ › and «Сьогодні» over a grid from Monday to Sunday, today in a filled circle, the picked day in a ring, the
   neighbouring months' days pale. It opens on today. A pale day pressed turns the month too.
3. **How many:** a dot for each meeting up to three; from four on, three dots and «+1», «+4».
4. **The picked day under it:** «17 грудня, четвер · 7 зустрічей», then its meetings by time: from and to, the subject, the
   place. All-day ones first, «весь день». As many as there are: this list scrolls, the month stays. In a window too low for
   both, they scroll together.
5. **Now:** today a meeting that is over is pale, one going on is marked «триває». «Підключитися» is on a meeting with a known link
   from 15 minutes before its start to its end, unless the user is in it. It opens the way the card's button does.
6. **Not shown:** cancelled meetings («главное чтобы не показывал задачи которые в статусе отменено») and declined ones.
7. **Reading:** the shown month is asked for when it is opened, and again every minute while it is on screen (5 minutes at first; the user, 2026-12-24: «что-то долго появлялась»). A month read
   once is shown at once the next time. One request at a time: months flipped past are not asked for.
8. **No VPN:** the days Soroka keeps for the reminders are shown (also when they were read later than the month), any other day says «Зустрічі з пошти не прочитано — увімкнений
   VPN?», or that the password is not taken. «Зустрічей немає» is said only of a day that was read. The foot says when the picked
   day was: «Оновлено: 14:31».

## Not in it

- Making, moving, answering or cancelling a meeting; who is invited; the meeting's text. That is the mail's own page.
- Other people's calendars and shared ones. Teams' own meetings: Teams has a calendar for them.

## Constraints

- Subjects and places never in the log: it has counts and the server's status. Links stay in the main process, the page gets
  an id. The months are in memory only; on disk stays the week, as now.
- The reminders, their file and their timing do not change.
- No server address, company name or login in the repo.

## Approaches

- **A month with dots, the picked day under it (chosen by the user).** The whole month without scrolling, today without a click.
- **A week as lines, a day unfolds.** Times are seen without a click, but the week is taller than the panel.
- **The mail's own calendar page in a window of Soroka.** Everything the mail has, but a sign-in of its own, a page made for a
  wide window, and its links open past Soroka.

## My calls

- One page with two tabs, not a second page of the panel: no extra renderer process.
- The week starts on Monday in all three languages.
- A meeting past midnight, or one of several days, is on each of its days.
- By the keyboard: the grid is one Tab stop, the arrows move the day.
- A meeting's line is no button: only «Підключитися» does something.
