# Terra — AI-Powered Smart Plant Health Monitoring & Irrigation System

```
frontend/    React dashboard (demo mode works with no backend)
backend/     FastAPI + SQLite: talks to the ESP32, serves the dashboard, hosts the AI hooks
firmware/    ESP32 Arduino sketch: soil moisture module (A0/D0) + DHT20 (I2C) + pump relay (auto/manual)
docs/        HARDWARE_AND_API.md  — wiring, how ESP32 ↔ UI communicate, local hosting, API, AI checklist
run_local.sh / run_local.bat    one-command local start
```

**Quick start (local)**
1. Install Node.js 18+ and Python 3.10+.
2. Run `./run_local.sh` (macOS/Linux/Pi) or double-click `run_local.bat` (Windows). First run creates `backend/.env` → edit the 3 secrets → run again.
3. Open http://localhost:8000 and sign in with `DASHBOARD_PASSWORD`.
4. Flash `firmware/terra_esp32/terra_esp32.ino` (see docs §3) with your PC's LAN IP.

**UI preview only (no backend, no hardware):** `cd frontend && npm install && npm run dev` — a demo bar (bottom-right) switches Normal / Low / Critical / Irrigating / Offline.
