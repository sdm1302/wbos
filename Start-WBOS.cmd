@echo off
title WBOS Local Development
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 22 LTS or newer from https://nodejs.org first.
 pause
 exit /b 1
)
if not exist node_modules (
 echo Installing WBOS dependencies. This needs an internet connection.
 call npm ci
 if errorlevel 1 (
  echo Installation failed. Check the message above.
  pause
  exit /b 1
 )
)
echo.
echo Open http://localhost:3000 in your browser once Ready appears below.
echo Keep this window open. Press Ctrl+C to stop the server.
echo Configure .env.local using README.md to enable real sign-in.
echo.
call npm run dev
pause
