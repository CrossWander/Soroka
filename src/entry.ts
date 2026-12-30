// The app's entry (package.json "main"): `Soroka.exe --mcp` is the MCP server an AI agent starts (mcpStdio.ts), and then
// nothing of the app loads — main.ts and base.ts take the single-instance lock and open windows at load. Else the app.
// `Soroka.exe --mcp --watch-post "post:…"`: ends when something new is written under that channel post (mcpStdio.ts watchPost), the same way.
// `Soroka.exe --mcp-remove`: the uninstaller takes Soroka out of the AI programs (mcpRemove.ts), likewise without the app.
// The switch stands first, where Soroka's own callers put it (mcp.ts launch, installer.nsh; in a dev run after the app's folder). The command of
// a Teams link has the link there, and a link with a quote in it could bring a switch of its own behind it.
const [mode, watch, post] = process.argv.slice(process.defaultApp ? 2 : 1);
if (mode === '--mcp-remove') void require('./mcpRemove').removeAll();
else if (mode === '--mcp' && watch === '--watch-post') require('./mcpStdio').watchPost(post ?? '');
else if (mode === '--mcp') require('./mcpStdio').serve();
else require('./main');
