@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title MidiFrame - Spec Studio

rem Default: http://127.0.0.1:4399/ and open the default browser.
rem Optional overrides for testing: MIDI_STUDIO_PORT=4400, MIDI_STUDIO_NO_OPEN=1
rem This .bat is deliberately ASCII-only: Chinese prompts live in prompts\*.txt
rem (UTF-8) and are printed with `type`, avoiding cmd.exe UTF-8 parsing bugs.
set "PORT=4399"
if defined MIDI_STUDIO_PORT set "PORT=%MIDI_STUDIO_PORT%"
set "OPEN_ARG=--open"
if "%MIDI_STUDIO_NO_OPEN%"=="1" set "OPEN_ARG=--no-open"

if not exist "dist\ui\server.js" goto :no_dist
if not exist "dist\studio\index.html" goto :no_dist

where node >nul 2>nul
if errorlevel 1 goto :no_node
where npm >nul 2>nul
if errorlevel 1 goto :no_node

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 goto :no_node

node scripts\doctor.mjs --deps-only
if errorlevel 1 (
  type "prompts\first-run.txt"
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 goto :install_failed
)

node scripts\doctor.mjs
if errorlevel 1 goto :server_failed

echo [MidiFrame] Starting Spec Studio: http://127.0.0.1:%PORT%/
echo [MidiFrame] Keep this window open; press Ctrl+C to stop.
echo [MidiFrame] Latest downloads: https://github.com/AlphergllnCc/MidiFrame/releases/latest
echo [MidiFrame] If the port is busy, check the URL printed below.
node "%~dp0dist\ui\server.js" --port %PORT% %OPEN_ARG%
if errorlevel 1 goto :server_failed
goto :eof

:no_node
type "prompts\no-node.txt"
pause
exit /b 1

:install_failed
type "prompts\install-failed.txt"
pause
exit /b 1

:no_dist
type "prompts\no-dist.txt"
pause
exit /b 1

:server_failed
type "prompts\server-failed.txt"
pause
exit /b 1
