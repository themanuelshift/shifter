@echo off
rem Starts the little local web server for SHIFTER and opens it in your browser.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
