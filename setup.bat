@echo off
REM Full setup for Windows: double-click this once on a new PC. After that, use run_local.bat to start Terra.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
set TERRA_SETUP_RC=%ERRORLEVEL%
echo.
pause
exit /b %TERRA_SETUP_RC%
