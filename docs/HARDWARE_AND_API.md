# Terra — hardware, communication, local hosting, API, AI checklist

## 1. How the ESP32 and the front end communicate

**They never talk directly.** The browser can't reach an ESP32 reliably (different networks, no HTTPS, no auth), so the Terra server sits in the middle. Both sides only make *outgoing* requests to it.

```mermaid
sequenceDiagram
  participant ESP as ESP32
  participant S as Terra server (FastAPI)
  participant UI as Dashboard (browser)
  loop every 5 s
    ESP->>S: POST /api/device/ingest {moisture_raw, temp, humidity, pump_on, last_run, cmd_ack}
    S-->>ESP: {config: mode/start/stop/limits/calibration, command: null or {id, run|stop, seconds, ttl}}
  end
  loop every 5 s (1.5 s while pump active)
    UI->>S: GET /api/status
    S-->>UI: sensors, pump state, thresholds
  end
  Note over UI,ESP: Manual "Irrigate now"
  UI->>S: POST /api/irrigation/run
  S->>S: validate (manual mode? device online? pump idle?) and store command (valid 30 s)
  ESP->>S: next 5 s POST
  S-->>ESP: command {id:7, type:run, seconds:5}
  ESP->>ESP: pump ON, own 5 s timer, then OFF
  ESP->>S: POST {pump_on:true, cmd_ack:7, cmd_result:"started"} … later {last_run:{manual,5 s}}
  UI->>S: GET /api/status → "Pump is running" → run appears in history
```

Key points
- **Up:** readings every 5 s. **Down:** the reply to that same request carries the settings and any command. No open ports, no MQTT broker, works behind any router.
- **Latency:** a button press reaches the pump within ≤ 5 s (the next ESP32 post). The UI shows *Sending to device… → Pump running… → done*.
- **Auto mode runs on the ESP32 itself** using the thresholds it last received (cached in flash). If Wi-Fi or the server goes down, watering rules keep working.
- **Safety lives on the device**, not the network: pump OFF at boot; manual run ends on the ESP32's own timer; hard cap 15 min per run; min gap between auto runs; auto never starts if the soil sensor looks faulty; manual commands are ignored in auto mode; old commands are never replayed after a reboot (commands expire after 30 s and each id runs once).
- **Mode switch:** Settings or Irrigation page → saved on the server → reaches the ESP32 in ≤ 5 s.

## 2. Parts and wiring (ESP32 DevKit v1, 30-pin)

| Part | Pin on part | ESP32 pin | Notes |
|---|---|---|---|
| **DHT20** (I2C temp + humidity) | VCC | **3V3** | 2.2–5.5 V; use 3V3 |
| | GND | GND | |
| | SDA | **GPIO21** | ESP32's default I2C data pin |
| | SCL | **GPIO22** | ESP32's default I2C clock pin. Modules usually have pull-ups built in; if reads fail add 4.7 kΩ from SDA and SCL to 3V3 |
| **Soil moisture module** | VCC | **3V3** | **Not 5 V** — A0 would then swing up to 5 V and can damage the ESP32's ADC |
| | GND | GND | |
| | A0 (analog) | **GPIO34** | ADC1, input-only, works with Wi-Fi on. This drives the moisture % |
| | D0 (digital) | **GPIO27** | Comparator output (LM393). Extra signal: shown in Settings and sent to the server. Trim the blue pot to set where it flips |
| **Relay module** (1-ch) | VCC | **VIN (5 V)** | |
| | GND | GND | |
| | IN | **GPIO26** | Active-LOW by default (`RELAY_ACTIVE_LOW 1`) |
| **Pump** | + wire | relay **COM → NO** | Separate supply for the pump; ESP32 pins never power it |

Pins used: 21, 22, 26, 27, 34 (+ 3V3, VIN, GND). All are safe, non-boot-strapping pins.

How the two moisture outputs are used
- **A0 (analog) → dashboard % and automatic irrigation.** Raw value (about 3200 dry in air → 1400 in water, depends on your probe) is converted using your Settings calibration.
- **D0 (digital) → diagnostic only.** It's a yes/no comparison made by the module; it can't give a percentage. The sketch reports it so you can check the sensor and set the module's pot sensibly. If your module's D0 is LOW when dry, set `D0_HIGH_MEANS_DRY 0` in the sketch.
- If your probe is the two-prong **resistive** type (YL-69/FC-28), it corrodes quickly when powered continuously and readings drift. A capacitive probe lasts much longer; or power the module from a spare GPIO only while measuring.

Pump wiring safety
- Relay switches the **positive** wire of a **low-voltage DC pump** (e.g. 5–12 V). Put a **1N4007 diode across the pump terminals** (stripe/cathode to +) to absorb switching spikes.
- If the relay doesn't click with the 3.3 V signal, use an opto-isolated relay module or a transistor driver.
- **Mains (230 V) pumps:** don't wire them yourself on a breadboard — use a properly rated contactor/relay in an enclosure, or have an electrician do it.
- Keep electronics out of the splash zone (IP65 box). Only the lower part of the capacitive probe is waterproof. Keep power adapters dry and use a decent 5 V / 2 A supply for the ESP32.
- Test first **without water**, with the pump disconnected: you should hear the relay click for 5 s when you press *Irrigate now*.

## 3. First-time setup

1. **Arduino IDE** → install "ESP32 by Espressif" board support; Library Manager: **only *ArduinoJson* v7** (the DHT20 is read directly over I2C — no sensor library needed).
2. Open `firmware/terra_esp32/terra_esp32.ino` and edit the block at the top:
   - `WIFI_SSID`, `WIFI_PASS` (2.4 GHz network)
   - `API_URL` → `http://<your-computer-LAN-IP>:8000/api/device/ingest` (**not** `localhost` — to the ESP32 that means itself)
   - `DEVICE_KEY` → same value as in `backend/.env`
3. Board: *ESP32 Dev Module* → Upload. Serial Monitor at 115200 should show `POST -> 200` and `CONFIG updated: AUTO …`. In **Devices**, Temperature and Humidity should read OK within ~5 s. If they show “No data”, check SDA/SCL wiring (an I2C scanner sketch should find address **0x38**).
4. In the dashboard, **Settings**: calibrate the soil probe (dry in air → “Use as dry”; dipped in water → “Use as wet”), set Start/Stop %, max run, min gap. Save.
5. **Test:** Manual mode → *Irrigate now* → relay clicks for 5 s. Auto mode: lift the probe out of the soil (reads dry) → after 15 s the pump starts; push it into wet soil → stops at the Stop %.

## 4. Host the front end locally

The front end is just static files; the backend serves them. One process, one URL.

**A. On your own PC (fastest)**
1. Install **Node.js 18+** (nodejs.org) and **Python 3.10+**.
2. In the project folder run `./run_local.sh` (macOS/Linux) or `run_local.bat` (Windows). First run creates `backend/.env` — set `DASHBOARD_PASSWORD`, `DEVICE_KEY`, `SECRET` (random strings), save, run again. It builds the front end, installs Python packages, and starts the server on port 8000.
3. Open **http://localhost:8000** and sign in.
4. **Find your PC's LAN IP** (Windows `ipconfig` → IPv4; macOS `ipconfig getifaddr en0`; Linux `hostname -I`), e.g. `192.168.1.50`. Put it in the ESP32's `API_URL`. On your phone (same Wi-Fi) open `http://192.168.1.50:8000`.
5. **Allow port 8000 through the firewall** (otherwise the ESP32/phone can't connect):
   - Windows (admin PowerShell): `New-NetFirewallRule -DisplayName "Terra" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow`
   - Ubuntu: `sudo ufw allow 8000/tcp`
6. **Reserve the IP** in your router (DHCP reservation for the PC) so the address doesn't change; otherwise the ESP32 will stop finding the server.
7. The PC must stay on and awake — if it sleeps, the ESP32 keeps watering in **auto** mode but the dashboard, history and manual button are unavailable.

**B. On a Raspberry Pi (recommended for 24/7)** — same steps; then make it start on boot (`/etc/systemd/system/terra.service`):
```ini
[Unit]
Description=Terra
After=network-online.target
[Service]
WorkingDirectory=/home/pi/terra-final/backend
ExecStart=/home/pi/terra-final/backend/.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
Restart=always
User=pi
[Install]
WantedBy=multi-user.target
```
`sudo systemctl enable --now terra` · logs: `journalctl -u terra -f`.

**C. Front-end development (hot reload):** terminal 1 `cd backend && uvicorn main:app --port 8000`; terminal 2 `cd frontend && echo "VITE_API_URL=" > .env.local && npm run dev` → http://localhost:5173 (it proxies `/api` to port 8000).

Local-network caveats
- Browsers only allow **desktop notifications** and **voice input** on `https://` or `localhost`. Over `http://192.168…` on a phone those two won't work; use **Telegram alerts** (Settings) for phone notifications.
- To reach it **away from home**, don't just open the router port. Use a tunnel/VPN such as Tailscale or Cloudflare Tunnel (gives HTTPS), or deploy to a small cloud VM with HTTPS. Then set the ESP32's `API_URL` to that address.
- Back up `backend/terra.db` occasionally.

## 5. API contract

All `/api/*` except `login` and `device/ingest` need `Authorization: Bearer <token>`. Timestamps ISO-8601 UTC.

| Method & path | Purpose |
|---|---|
| `POST /api/device/ingest` (header `X-Device-Key`) | ESP32 → server: `{device_id, moisture_raw?, temperature?, humidity?, rssi?, fw?, pump_on, pump_reason?, last_run?:{seq,reason,sec}, cmd_ack?, cmd_result?}` → `{ok, config:{mode,start,stop,max_run_s,min_gap_s,dry_raw,wet_raw,manual_run_s}, command:null\|{id,type:run\|stop,seconds,ttl_s}}` |
| `POST /api/login` | `{password}` → `{token}` |
| `GET /api/status` | `{device, sensors:{moisture,moisture_raw,temperature,humidity}, pump:{on,reason,mode,pending,last_run,manual_run_s}, thresholds, unread, profile}` |
| `POST /api/irrigation/run` | Manual 5 s run. 409 if not manual mode / device offline / pump running / command already pending |
| `POST /api/irrigation/stop` | Stop pump now (any mode) |
| `GET /api/irrigation/history` | Last 20 runs `{id,ts,reason,seconds}` |
| `GET /api/sensors/history?metric=&range=` | metric `moisture\|temperature\|humidity`, range `6H\|24H\|7D\|30D` → `[{ts,v}]` |
| `GET /api/analytics?range=` | `{moisture,temperature,humidity,cycles,water_s,daily:[{k,c}]}` |
| `GET /api/devices` · `GET /api/alerts` · `POST /api/alerts/read` | Device/sensor health · alerts |
| `GET/PUT /api/settings` | `{mode,soil_start,soil_stop,soil_critical,max_run_min,min_gap_min,moisture_dry_raw,moisture_wet_raw,telegram_chat_id,name}` (validated: critical < start < stop ≤ 100) |
| `POST /api/disease/predict` · `GET …/history` · `POST …/feedback` | Leaf analysis (503 until the model is installed) |
| `POST /api/chat` | `{messages,lang:'en'\|'ml',context}` → `{reply}` (503 until `ANTHROPIC_API_KEY` is set) |

Alerts raised by the server: soil critically low (2 consecutive readings), recovered, device offline/reconnected, and **“pump ran the full max time but soil is still dry — check the water source”** (this replaces a water-level sensor: if the tank is empty or the pump/tube is blocked, moisture won't rise).

## 6. Manual work: disease analysis

Install `pip install -r backend/requirements-ai.txt` first. Code is ready (`backend/ai/disease.py`) but returns “model not installed” until you provide a model — I did not ship a fake one.
1. Choose crops you can validate. 2. Gather data: PlantVillage plus **your own phone photos from real fields** (PlantVillage-only models drop sharply on field photos); include *healthy* and *not-a-leaf* classes. 3. Have an agronomist verify labels. 4. Fine-tune a small model (MobileNetV3 / EfficientNet-B0, 224 px, strong augmentation); **test on different fields/phones/dates than you trained on**; report per-class precision/recall. 5. Export ONNX → `backend/ai/models/disease.onnx` + `labels.json`; match `INPUT_SIZE/MEAN/STD` to training. 6. Set `MIN_CONF` from validation data. 7. Fill `backend/ai/kb/treatments.json` (English + Malayalam) from official guidance (KAU Package of Practices / Krishi Bhavan), reviewed by an expert and a native speaker — never let an LLM invent pesticide names or doses. 8. Field-test 30–50 unseen photos before showing farmers. 9. Use the “Was this correct?” feedback to retrain.

## 7. Manual work: chatbot (English + Malayalam)

Needs `requirements-ai.txt` too. Code is ready (`backend/ai/chatbot.py`, hosted LLM, receives live readings + pump mode) but returns 503 until you add `ANTHROPIC_API_KEY` to `backend/.env`.
1. Create the key (console.anthropic.com); keep it server-side only. 2. Add vetted reference notes as `.md` files in `backend/ai/kb/`. 3. Review the system prompt (`SYSTEM`) — tone, scope, “never invent pesticide doses”, region. 4. Test ~50 real farmer questions in Malayalam/English/mixed with a native speaker and fix via prompt + notes. 5. Test the mic button on your phones (Web Speech API `ml-IN`, Chrome/Android; needs https or localhost). 6. Add rate limits before exposing it publicly.

## 8. Before you rely on it

- Set strong secrets; don't commit `.env`. Back up `terra.db`.
- Tune **Max run time** and **Min gap** to your pump flow and soil; start conservative.
- Check the failure modes with the pump disconnected: unplug Wi-Fi mid-run (manual must still stop at 5 s), unplug the soil probe (auto must refuse to start), power-cycle (pump must be OFF at boot).
- The dashboard has a single shared password (one farm). Multiple users/farms need real accounts.

## 9. What was and wasn't tested

- **Tested here:** backend (auth, command lifecycle, alerts, validation) and front end (all pages, every demo state, real login/settings/irrigate flow in a browser against the real backend with a simulated ESP32).
- **Firmware:** type-checked against the real ArduinoJson library (core 2.x and 3.x branches) with a simulated DHT20 on the I2C bus and its pump logic was run in a host simulation (23 checks: DHT20 decoding incl. CRC rejection and unplug/recover, A0 read, boot OFF, 5 s manual run, auto start/stop, min gap, max run, sensor fault, command ignored in auto). It has **not** been compiled with the Arduino toolchain or run on a real ESP32 — expect small fixes on first upload.
- **Not tested:** real DHT20/moisture-module readings, the disease model, chatbot (need your model/API key), Telegram sending, real relay/pump wiring.
