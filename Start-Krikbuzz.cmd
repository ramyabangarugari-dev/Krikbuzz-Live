@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 or later is required. Install it from your approved software source.
  pause
  exit /b 1
)
node scripts\setup.mjs
if errorlevel 1 (
  echo Setup stopped. Review the error above and README.md.
  pause
  exit /b 1
)
pause
