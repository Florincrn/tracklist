@echo off
title Tracklist
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js nu este instalat. Instaleaza-l de pe https://nodejs.org & pause & exit /b 1)
node --disable-warning=ExperimentalWarning src\server.js --open
pause
