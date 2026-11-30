@echo off
rem Double-click to start RelayDesk locally at http://localhost:3000. Works from any folder.
rem First time only: run scripts\setup.ps1 (see README.md). Extra switches are passed through, e.g. "-Dev" or "-Lan".
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run.ps1" %*
if errorlevel 1 pause
