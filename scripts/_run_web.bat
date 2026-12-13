@echo off
title ConferenceHub ^| Web :8101
cd /d "%~dp0..\web"
call npm run start
pause
