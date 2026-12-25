// The app's entry (package.json "main"): `Soroka.exe --mcp` is the MCP server an AI agent starts (mcpStdio.ts), and then
// nothing of the app loads — main.ts and base.ts take the single-instance lock and open windows at load. Else the app.
// `Soroka.exe --mcp --watch-post "post:…"`: ends when something new is written under that channel post (mcpStdio.ts watchPost), the same way.
// `Soroka.exe --mcp-remove`: the uninstaller takes Soroka out of the AI programs (mcpRemove.ts), likewise without the app.
if (process.argv.includes('--mcp-remove')) void require('./mcpRemove').removeAll();
else if (process.argv.includes('--watch-post')) require('./mcpStdio').watchPost(process.argv[process.argv.indexOf('--watch-post') + 1] ?? '');
else if (process.argv.includes('--mcp')) require('./mcpStdio').serve();
else require('./main');
