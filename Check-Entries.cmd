@echo off
setlocal
cd /d "%~dp0"
node local-check.js
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "%~dp0public\index.html"
