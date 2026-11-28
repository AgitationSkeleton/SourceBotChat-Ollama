@echo off
cd /d "%~dp0"
node verify-config.js || exit /b 1
node server.js
