; Soroka's additions to electron-builder's installer, which includes build/installer.nsh by default.

; Windows caches a shortcut's icon by where it points (the file and the index), not by what that file holds now. After an
; update with a new icon, the desktop and Start shortcuts, the taskbar button, Start search and "Programs and Features"
; kept the old picture of Soroka.exe,0 (0.33.3: neither ie4uinit -show nor electron-builder's own SHChangeNotify helped,
; only restarting Explorer with its icon cache deleted, which froze the desktop for a while). So each version points them
; at its own copy of the icon, a path Windows has not cached; the next update's uninstall step deletes the install folder
; and the old copy with it.

; a shortcut that exists (the user may have deleted one) is made again as electron-builder makes it, with that icon
!macro sorokaRelink LINK
  ${if} ${FileExists} "${LINK}"
    CreateShortCut "${LINK}" "$appExe" "" "$INSTDIR\icon-${VERSION}.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
  ${endIf}
!macroend

!macro customInstall
  File "/oname=$INSTDIR\icon-${VERSION}.ico" "${BUILD_RESOURCES_DIR}\icon.ico"
  !insertmacro sorokaRelink "$newStartMenuLink"
  !insertmacro sorokaRelink "$newDesktopLink"
  !insertmacro sorokaRelink "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${SHORTCUT_NAME}.lnk"
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayIcon "$INSTDIR\icon-${VERSION}.ico"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  ; electron-builder has just copied this installer to %LOCALAPPDATA%\soroka-updater for electron-updater's partial
  ; downloads. Soroka updates itself (src/update.ts) and never reads it: 100+ MB of nothing, on every install.
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\soroka-updater"
!macroend

; Agents' MCP servers (`Soroka.exe --mcp`, src/mcpStdio.ts), one per Claude Code or Codex session, run from the install folder
; too, and electron-builder's check takes any process there for the app: «Soroka is running» on every update while an agent
; is open. They are not the app: stopped quietly first (an agent starts its server again), then electron-builder's own check.
; Defining this macro drops that check's include and variable from allowOnlyOneInstallerInstance.nsh: they come back here.
!include "getProcessInfo.nsh"
Var pid
; Each `--mcp` has Chromium children (GPU, network service) whose command lines lack `--mcp`: they go with their parent.
!macro customCheckAppRunning
  nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "$$all = Get-CimInstance -ClassName Win32_Process; $$ids = @($$all | ? {$$_.Path -and $$_.Path.StartsWith('$INSTDIR', 'CurrentCultureIgnoreCase') -and $$_.CommandLine -match ' --mcp( |$$)'} | % { $$_.ProcessId }); $$all | ? { $$ids -contains $$_.ProcessId -or $$ids -contains $$_.ParentProcessId } | % { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
  Pop $0
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

; Uninstalled for good (not on the way to a newer version): Soroka out of the agents «Доступ агентів до Сороки» added it to,
; or every agent session would start a server that is gone. A program without that entry just says so.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Soroka out of Claude Code, Codex, Gemini CLI and VS Code's mcp.json (mcpRemove.ts): the exe is still here before the files go
    nsExec::Exec `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --mcp-remove`
    Pop $0
    ; Soroka out of Windows' apps for Teams links (linkHandler.ts registerLinks); the user's own pick of it goes with the app
    DeleteRegKey HKCU "Software\Classes\Soroka.TeamsLink"
    DeleteRegKey HKCU "Software\Soroka\Capabilities"
    DeleteRegKey /ifempty HKCU "Software\Soroka"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Soroka"
  ${endIf}
!macroend
