# Contributing

Thanks for wanting to help. Soroka is a personal project, so a few things make a contribution easy to take.

## Before you start

- **Open an issue first** for anything bigger than a small fix, so we agree on the idea before you spend time on it.
- **A security problem** goes to a [private report](SECURITY.md), not to an issue or a pull request.

## Build and run

```bash
npm ci
npm --prefix tools/vue-check ci   # the pages' type check, once
npm start          # run from source
npm run dist       # check the pages, build the installer into release/
```

- The app's pages are Vue (`web/<page>/`). Vite builds them into `dist/ui/`; `npm start` and `npm run dist` do that for you.

- Inside a VS Code terminal, remove `ELECTRON_RUN_AS_NODE` first. VS Code sets it, and with it Electron starts as plain Node.
- Close the installed Soroka before `npm start`. Both use the same single-instance lock and the same port.
- The dev run uses the same data folder, `%APPDATA%\Soroka`, as the installed app. Never commit anything from it.

## A change

- `npx tsc`, `npm run check` (the pages' types) and `npm test` must pass with no errors; a change to a page in `web/`, `npm run test:ui` too.
- Try the change on your own Teams. Use your own chat with yourself («(you)» in the chat list) for anything that sends, and delete the test messages afterwards.
- Every text the user sees goes into `src/i18n.ts` in all three languages: Ukrainian, English, Russian.
- Keep the change to what it is for: no unrelated renames or reformatting.
- Comments say why the code does what it does, not what it does.
- Teams changes its page often. A new selector deserves a comment saying where it was seen, or that it was not seen live yet.

## Safety rules the code keeps

- Nothing is sent to a chat without the user's click: in Soroka's window, or on its question in the agent's own session. One exception, off until the user turns it on for a channel or a group chat (Settings → AI → Takes questions itself): their «taken» text to a new question there and, where they set it to answer by itself, one answer to that question, labelled as an AI's and shown to them for a minute before it goes. Never in a one-on-one. Of what it wrote Soroka deletes by itself only that «taken» text, where somebody else took the question before it.
- A file an agent sends is asked about every time, by its full path and size; no leave given to the agent covers it, and Soroka's own data is never sent.
- What the app asks an AI on its own goes only to an AI without tools. One exception, off until the user turns it on (Settings → AI → Takes questions itself): a question that setting lets in goes to Claude Code, which can only read, and only the projects folder without its files of settings and passwords.
- Chats and people on «Not to AI» never reach any AI.
- No telemetry, and no server of the project's own.

A change that weakens one of these will not be taken.

## License

By contributing you agree that your contribution is licensed under the [Apache-2.0 license](LICENSE) of this project.
