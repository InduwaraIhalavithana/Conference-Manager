@echo off
title ConferenceHub ^| Web :8100
cd /d "%~dp0..\web"
call npm run start
pause
