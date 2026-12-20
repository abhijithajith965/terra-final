@echo off
REM One-command local start for Windows. Double-click it, or run from the project folder.
cd /d "%~dp0"
if not exist backend\.env (
  copy backend\.env.example backend\.env >nul
  echo Created backend\.env - EDIT the 3 secrets in Notepad, save, then run this again.
  notepad backend\.env
  exit /b 1
)
echo VITE_API_URL=> frontend\.env.local
if not exist frontend\node_modules ( pushd frontend & call npm install & popd )
pushd frontend & call npm run build & popd
if not exist backend\.venv ( py -m venv backend\.venv )
backend\.venv\Scripts\pip install -q -r backend\requirements.txt
echo.
echo Open http://localhost:8000    Phone/ESP32 use http://YOUR-PC-IP:8000   (find the IP with: ipconfig)
cd backend
.venv\Scripts\uvicorn main:app --host 0.0.0.0 --port 8000
