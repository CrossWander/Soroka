// The app's entry (package.json "main"): `Soroka.exe --mcp` is the MCP server an AI agent starts (mcpStdio.ts), and then
// nothing of the app loads — main.ts and base.ts take the single-instance lock and open windows at load. Else the app.
if (process.argv.includes('--mcp')) require('./mcpStdio').serve();
else require('./main');
