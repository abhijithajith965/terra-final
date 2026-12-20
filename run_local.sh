#!/usr/bin/env bash
# One-command local start (macOS / Linux / Raspberry Pi). Run from the project folder:  ./run_local.sh
set -e
cd "$(dirname "$0")"
if [ ! -f backend/.env ]; then cp backend/.env.example backend/.env; echo ">> Created backend/.env — EDIT the 3 secrets, then run this script again."; exit 1; fi
echo "VITE_API_URL=" > frontend/.env.local
[ -d frontend/node_modules ] || (cd frontend && npm install)
(cd frontend && npm run build)
[ -d backend/.venv ] || python3 -m venv backend/.venv
backend/.venv/bin/pip install -q -r backend/requirements.txt
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
[ -n "$IP" ] || IP=$(ipconfig getifaddr en0 2>/dev/null || echo "YOUR-PC-IP")
echo ">> Open http://localhost:8000   |   phone / ESP32 use http://$IP:8000"
cd backend && exec .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
