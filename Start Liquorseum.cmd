@echo off
setlocal
title Liquorseum
set "browserOption=-NoBrowser"
if /i "%~1"=="-NoBrowser" set "browserOption="
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1" %browserOption% %*
if errorlevel 1 (
    pause
    exit /b 1
)
