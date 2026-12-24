@echo off
setlocal
cd /d "%~dp0"
title MidiFrame - Spec Studio
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo [MidiFrame] Node.js 20+ is required. Install it from https://nodejs.org/ and run start.bat again.
  pause
  exit /b 1
)
if not exist "node_modules\" (
  echo [MidiFrame] First run: installing runtime dependencies ^(npm install --omit=dev^)...
  echo [MidiFrame] This needs network access and usually takes 30-60 seconds.
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [MidiFrame] npm install failed. Check your network, then run start.bat again.
    pause
    exit /b 1
  )
)
if not exist "dist\ui\server.js" (
  echo [MidiFrame] dist\ui\server.js was not found. Run "npm install" then "npm run studio:build", or use the packaged Studio zip.
  pause
  exit /b 1
)
echo [MidiFrame] Starting Spec Studio at http://127.0.0.1:4173/ ...
node "%~dp0dist\ui\server.js" --open
if errorlevel 1 (
  echo.
  echo [MidiFrame] Studio server exited with an error. See messages above.
  pause
)
endlocal