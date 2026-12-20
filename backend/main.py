"""Terra backend: ESP32 <-> /api/device/ingest (readings up, config + commands down) <-> SQLite <-> dashboard API. Run: uvicorn main:app --host 0.0.0.0 --port 8000"""
import base64, hashlib, hmac, json, os, sqlite3, threading, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from ai import chatbot, disease

def _load_env(path=Path(__file__).parent / ".env"):             # tiny .env reader (no extra dependency)
    if path.exists():
        for line in path.read_text().splitlines():
            line = line.split(" #")[0].strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1); os.environ.setdefault(k.strip(), v.strip())
_load_env()

PASSWORD = os.getenv("DASHBOARD_PASSWORD", ""); DEVICE_KEY = os.getenv("DEVICE_KEY", ""); SECRET = os.getenv("SECRET", "")
DEV = os.getenv("TERRA_DEV") == "1"
if not DEV and not (PASSWORD and DEVICE_KEY and SECRET):
    raise SystemExit("Set DASHBOARD_PASSWORD, DEVICE_KEY and SECRET (see .env.example), or TERRA_DEV=1 for local testing.")
PASSWORD, DEVICE_KEY, SECRET = PASSWORD or "dev", DEVICE_KEY or "dev", SECRET or "dev-secret"
OFFLINE_AFTER = int(os.getenv("OFFLINE_AFTER_S", "120")); TG = os.getenv("TELEGRAM_BOT_TOKEN", "")
DB_PATH = os.getenv("DB_PATH", "terra.db"); CONFIRM = 2; MANUAL_RUN_S = 5; CMD_TTL_S = 30

app = FastAPI(title="Terra")
if os.getenv("CORS_ORIGINS"):
    app.add_middleware(CORSMiddleware, allow_origins=os.environ["CORS_ORIGINS"].split(","), allow_methods=["*"], allow_headers=["*"])
lock = threading.Lock()
now = lambda: datetime.now(timezone.utc)
iso = lambda d=None: (d or now()).isoformat(timespec="seconds").replace("+00:00", "Z")
parse = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))

def db():
    c = sqlite3.connect(DB_PATH, check_same_thread=False); c.row_factory = sqlite3.Row; return c
with db() as c:
    c.executescript("""
    CREATE TABLE IF NOT EXISTS readings(ts TEXT, moisture REAL, moisture_raw INT, temperature REAL, humidity REAL);
    CREATE INDEX IF NOT EXISTS ix_r ON readings(ts);
    CREATE TABLE IF NOT EXISTS device(id TEXT PRIMARY KEY, last_seen TEXT, rssi INT, fw TEXT, pump_on INT DEFAULT 0, pump_reason TEXT);
    CREATE TABLE IF NOT EXISTS irrigation(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, reason TEXT, seconds INT);
    CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT, text TEXT, ts TEXT, read INT DEFAULT 0);
    CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS analyses(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, plant TEXT, result TEXT, healthy INT, conf REAL, feedback INT);
    """)
    c.execute("DELETE FROM readings WHERE ts < ?", (iso(now() - timedelta(days=90)),))

DEFAULTS = dict(name="Farmer", mode="auto", soil_start=30, soil_stop=35, soil_critical=20, max_run_min=10, min_gap_min=120,
                moisture_dry_raw=3200, moisture_wet_raw=1400, telegram_chat_id="")
def kv_get(k, d=None):
    r = db().execute("SELECT v FROM kv WHERE k=?", (k,)).fetchone(); return json.loads(r["v"]) if r else d
def kv_set(k, v):
    with lock, db() as c: c.execute("INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, json.dumps(v)))
settings = lambda: {**DEFAULTS, **kv_get("settings", {})}

# ---------- auth ----------
def sign(p: str) -> str: return hmac.new(SECRET.encode(), p.encode(), hashlib.sha256).hexdigest()
def make_token() -> str:
    p = base64.urlsafe_b64encode(json.dumps({"exp": time.time() + 30 * 86400}).encode()).decode(); return f"{p}.{sign(p)}"
def user(authorization: str = Header(None)):
    try:
        p, s = (authorization or "").removeprefix("Bearer ").split(".")
        if hmac.compare_digest(s, sign(p)) and json.loads(base64.urlsafe_b64decode(p))["exp"] > time.time(): return
    except Exception: pass
    raise HTTPException(401, "Not signed in")
class Login(BaseModel): password: str
@app.post("/api/login")
def login(b: Login):
    if not hmac.compare_digest(b.password.encode(), PASSWORD.encode()): time.sleep(1); raise HTTPException(401, "Wrong password")
    return {"token": make_token()}

# ---------- notifications ----------
def telegram(text: str):
    cid = settings()["telegram_chat_id"]
    if not (TG and cid): return
    def go():
        try: urllib.request.urlopen(urllib.request.Request(f"https://api.telegram.org/bot{TG}/sendMessage",
            urllib.parse.urlencode({"chat_id": cid, "text": text}).encode()), timeout=10)
        except Exception as e: print("telegram failed:", e)
    threading.Thread(target=go, daemon=True).start()
def add_alert(level, text, notify=True):
    with lock, db() as c: c.execute("INSERT INTO alerts(level,text,ts) VALUES(?,?,?)", (level, text, iso()))
    if notify: telegram(("🔴 " if level == "critical" else "🟠 " if level == "warning" else "ℹ️ " if level == "info" else "✅ ") + "Terra: " + text)

# ---------- device ingest (called by the ESP32; the response carries config + commands back down) ----------
class LastRun(BaseModel): seq: int; reason: str = Field(pattern="^(auto|manual)$"); sec: int = Field(ge=0, le=3600)
class Ingest(BaseModel):
    device_id: str = Field(max_length=40)
    moisture_raw: int | None = None
    soil_d0_dry: bool | None = None            # module D0 comparator output (diagnostic)
    temperature: float | None = Field(None, ge=-40, le=80)
    humidity: float | None = Field(None, ge=0, le=100)
    rssi: int | None = None
    fw: str | None = Field(None, max_length=20)
    pump_on: bool = False
    pump_reason: str | None = Field(None, max_length=10)
    last_run: LastRun | None = None
    cmd_ack: int | None = None
    cmd_result: str | None = Field(None, max_length=60)

clamp = lambda v: max(0.0, min(100.0, v))
def device_config(s):
    return {"mode": s["mode"], "start": s["soil_start"], "stop": s["soil_stop"], "max_run_s": int(s["max_run_min"] * 60),
            "min_gap_s": int(s["min_gap_min"] * 60), "dry_raw": s["moisture_dry_raw"], "wet_raw": s["moisture_wet_raw"], "manual_run_s": MANUAL_RUN_S}
def pending_command():
    c = kv_get("command")
    if c and time.time() - c["created"] < CMD_TTL_S: return c
    if c: kv_set("command", None); add_irrigation_note("Command expired — device did not pick it up")
    return None
def add_irrigation_note(text):
    add_alert("info", text, notify=False)
def new_command(type_, seconds=0):
    n = kv_get("cmd_counter", 0) + 1; kv_set("cmd_counter", n)
    kv_set("command", {"id": n, "type": type_, "seconds": seconds, "created": time.time()}); return n

@app.post("/api/device/ingest")
def ingest(b: Ingest, x_device_key: str = Header(None)):
    if not hmac.compare_digest(x_device_key or "", DEVICE_KEY): raise HTTPException(401, "Bad device key")
    s = settings(); t = iso()
    moist = None if b.moisture_raw is None else round(clamp((s["moisture_dry_raw"] - b.moisture_raw) / (s["moisture_dry_raw"] - s["moisture_wet_raw"]) * 100), 1)
    latest_row = {"ts": t, "moisture": moist, "moisture_raw": b.moisture_raw, "soil_d0_dry": b.soil_d0_dry, "temperature": b.temperature, "humidity": b.humidity}
    kv_set("latest", latest_row)
    store = time.time() - kv_get("last_store", 0) >= 30          # ESP posts every ~5 s; keep history every 30 s
    if store: kv_set("last_store", time.time())
    with lock, db() as c:
        if store: c.execute("INSERT INTO readings VALUES(?,?,?,?,?)", (t, moist, b.moisture_raw, b.temperature, b.humidity))
        c.execute("INSERT INTO device VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen, rssi=excluded.rssi, fw=excluded.fw, pump_on=excluded.pump_on, pump_reason=excluded.pump_reason",
                  (b.device_id, t, b.rssi, b.fw, int(b.pump_on), b.pump_reason))
    if kv_get("offline_flag"): kv_set("offline_flag", False); add_alert("info", "Device reconnected")
    if b.last_run and b.last_run.seq != kv_get("last_seq"):        # a pump run finished since the last report
        kv_set("last_seq", b.last_run.seq)
        with lock, db() as c: c.execute("INSERT INTO irrigation(ts,reason,seconds) VALUES(?,?,?)", (t, b.last_run.reason, b.last_run.sec))
        if b.last_run.reason == "auto" and b.last_run.sec >= s["max_run_min"] * 60 - 3 and moist is not None and moist < s["soil_stop"]:
            add_alert("warning", f"Pump ran the full {s['max_run_min']} min but soil is still dry ({moist:.0f}%) — check the water source, pump and tubing")
    c0 = kv_get("command")
    if c0 and b.cmd_ack == c0["id"]:                                # device picked the command up
        kv_set("command", None)
        add_irrigation_note(f"Pump command ({c0['type']}): {b.cmd_result or 'done'}")
    if moist is not None: evaluate_soil(moist, s)
    cmd = pending_command()
    return {"ok": True, "server_time": t, "config": device_config(s),
            "command": {"id": cmd["id"], "type": cmd["type"], "seconds": cmd["seconds"], "ttl_s": int(CMD_TTL_S - (time.time() - cmd["created"]))} if cmd else None}

def evaluate_soil(m, s):
    cur = kv_get("soil_state", "ok")
    cand = "critical" if m < s["soil_critical"] else ("ok" if m >= s["soil_start"] else cur)
    if cand == cur: kv_set("soil_pending", 0); return
    n = kv_get("soil_pending", 0) + 1; kv_set("soil_pending", n)
    if n >= CONFIRM:
        kv_set("soil_state", cand); kv_set("soil_pending", 0)
        if cand == "critical": add_alert("critical", f"Soil moisture critically low ({m:.0f}%)" + (" — pump is in manual mode, tap Irrigate now" if s["mode"] == "manual" else ""))
        else: add_alert("resolved", f"Soil moisture back to normal ({m:.0f}%)")

def watchdog():
    while True:
        time.sleep(30)
        try:
            d = db().execute("SELECT * FROM device ORDER BY last_seen DESC LIMIT 1").fetchone()
            if d and (now() - parse(d["last_seen"])).total_seconds() > OFFLINE_AFTER and not kv_get("offline_flag"):
                kv_set("offline_flag", True); add_alert("info", "Device went offline — automatic irrigation continues on the device only if it still has power")
        except Exception as e: print("watchdog:", e)
threading.Thread(target=watchdog, daemon=True).start()

# ---------- dashboard API ----------
def device_row(): return db().execute("SELECT * FROM device ORDER BY last_seen DESC LIMIT 1").fetchone()
def online(d): return bool(d) and (now() - parse(d["last_seen"])).total_seconds() <= OFFLINE_AFTER
def last_run_row(): 
    r = db().execute("SELECT * FROM irrigation ORDER BY id DESC LIMIT 1").fetchone(); return dict(r) if r else None

@app.get("/api/status", dependencies=[Depends(user)])
def status():
    s, r, d = settings(), kv_get("latest", {}), device_row(); cmd = pending_command()
    return {"device": {"id": d["id"] if d else None, "name": "ESP32 — Greenhouse", "online": online(d), "last_seen": d["last_seen"] if d else None, "rssi": d["rssi"] if d else None, "firmware": d["fw"] if d else None},
            "sensors": {k: r.get(k) for k in ("moisture", "moisture_raw", "soil_d0_dry", "temperature", "humidity")},
            "pump": {"on": bool(d and d["pump_on"]) and online(d), "reason": d["pump_reason"] if d else None, "mode": s["mode"], "pending": cmd["type"] if cmd else None,
                     "last_run": last_run_row(), "manual_run_s": MANUAL_RUN_S},
            "thresholds": {k: s[k] for k in ("soil_start", "soil_stop", "soil_critical", "max_run_min", "min_gap_min")},
            "unread": db().execute("SELECT COUNT(*) n FROM alerts WHERE read=0").fetchone()["n"], "profile": {"name": s["name"]}}

@app.post("/api/irrigation/run", dependencies=[Depends(user)])
def irrigate():
    s, d = settings(), device_row()
    if not online(d): raise HTTPException(409, "Device is offline — cannot send a command")
    if s["mode"] != "manual": raise HTTPException(409, "Switch to Manual mode to irrigate by hand")
    if d["pump_on"]: raise HTTPException(409, "Pump is already running")
    if pending_command(): raise HTTPException(409, "A command is already waiting for the device")
    return {"ok": True, "command_id": new_command("run", MANUAL_RUN_S)}
@app.post("/api/irrigation/stop", dependencies=[Depends(user)])
def stop_pump():
    if not online(device_row()): raise HTTPException(409, "Device is offline — cannot send a command")
    return {"ok": True, "command_id": new_command("stop")}
@app.get("/api/irrigation/history", dependencies=[Depends(user)])
def irrigation_history(): return [dict(r) for r in db().execute("SELECT * FROM irrigation ORDER BY id DESC LIMIT 20")]

HOURS = {"6H": 6, "24H": 24, "7D": 168, "30D": 720}
@app.get("/api/sensors/history", dependencies=[Depends(user)])
def history(metric: str, range: str = "24H"):
    if metric not in ("moisture", "temperature", "humidity") or range not in HOURS: raise HTTPException(422, "Bad metric or range")
    h = HOURS[range]; bucket = max(30, h * 3600 // 60)
    rows = db().execute(f"SELECT MIN(ts) ts, AVG({metric}) v FROM readings WHERE ts>=? AND {metric} IS NOT NULL GROUP BY CAST(strftime('%s',ts)/? AS INT) ORDER BY ts",
                        (iso(now() - timedelta(hours=h)), bucket)).fetchall()
    return [{"ts": r["ts"], "v": round(r["v"], 1)} for r in rows]

@app.get("/api/analytics", dependencies=[Depends(user)])
def analytics(range: str = "7D"):
    if range not in HOURS: raise HTTPException(422, "Bad range")
    start = now() - timedelta(hours=HOURS[range]); since = iso(start); c = db()
    a = c.execute("SELECT AVG(moisture) m, AVG(temperature) t, AVG(humidity) h FROM readings WHERE ts>=?", (since,)).fetchone()
    runs = c.execute("SELECT ts, seconds FROM irrigation WHERE ts>=?", (since,)).fetchall()
    hourly = range == "24H"; keyf = (lambda d: d.strftime("%H:00")) if hourly else (lambda d: d.strftime("%d %b"))
    keys = {}; step = timedelta(hours=1) if hourly else timedelta(days=1); d = start
    while d <= now(): keys.setdefault(keyf(d), 0); d += step
    for r in runs: k = keyf(parse(r["ts"])); keys[k] = keys.get(k, 0) + 1
    return {"moisture": a["m"], "temperature": a["t"], "humidity": a["h"], "cycles": len(runs), "water_s": sum(r["seconds"] for r in runs),
            "daily": [{"k": k, "c": v} for k, v in keys.items()]}

@app.get("/api/devices", dependencies=[Depends(user)])
def devices():
    d, r = device_row(), kv_get("latest", {})
    if not d: return []
    ok = lambda k: r.get(k) is not None
    return [{"id": d["id"], "name": "ESP32 — Greenhouse", "online": online(d), "last_seen": d["last_seen"], "rssi": d["rssi"], "firmware": d["fw"], "connection": "Wi-Fi · HTTP(S)",
             "sensors": [{"name": "Soil moisture", "part": "Moisture module (A0 + D0)", "pin": "GPIO34 / GPIO27", "ok": ok("moisture_raw")},
                         {"name": "Temperature", "part": "DHT20 (I2C)", "pin": "GPIO21 SDA / GPIO22 SCL", "ok": ok("temperature")},
                         {"name": "Humidity", "part": "DHT20 (I2C)", "pin": "GPIO21 SDA / GPIO22 SCL", "ok": ok("humidity")},
                         {"name": "Pump relay", "part": "1-ch relay module", "pin": "GPIO26", "ok": True}]}]

@app.get("/api/alerts", dependencies=[Depends(user)])
def alerts(): return [dict(r, read=bool(r["read"])) for r in db().execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 50")]
@app.post("/api/alerts/read", dependencies=[Depends(user)])
def alerts_read():
    with lock, db() as c: c.execute("UPDATE alerts SET read=1")

class SettingsIn(BaseModel):
    name: str = Field(max_length=40); mode: str = Field(pattern="^(auto|manual)$")
    soil_start: float = Field(gt=0, le=100); soil_stop: float = Field(gt=0, le=100); soil_critical: float = Field(gt=0, lt=100)
    max_run_min: float = Field(ge=1, le=60); min_gap_min: float = Field(ge=0, le=1440)
    moisture_dry_raw: int; moisture_wet_raw: int; telegram_chat_id: str = Field("", max_length=30)
@app.get("/api/settings", dependencies=[Depends(user)])
def get_settings(): return settings()
@app.put("/api/settings", dependencies=[Depends(user)])
def put_settings(b: SettingsIn):
    if not b.soil_critical < b.soil_start < b.soil_stop: raise HTTPException(422, "Need: critical < start < stop")
    if not b.moisture_dry_raw > b.moisture_wet_raw: raise HTTPException(422, "Dry raw must exceed wet raw")
    kv_set("settings", b.model_dump()); return settings()

# ---------- AI ----------
def sniff(data: bytes): return data[:3] == b"\xff\xd8\xff" or data[:4] == b"\x89PNG"
@app.post("/api/disease/predict", dependencies=[Depends(user)])
async def predict(file: UploadFile = File(...), lang: str = Form("en")):
    data = await file.read()
    if len(data) > 10_000_000: raise HTTPException(413, "Image too large (max 10 MB)")
    if not sniff(data): raise HTTPException(415, "Only JPG or PNG images are accepted")
    try: res = disease.predict(data, lang if lang in ("en", "ml") else "en")
    except disease.ModelNotInstalled as e: raise HTTPException(503, str(e))
    except Exception as e: print("disease error:", e); raise HTTPException(422, "Could not analyze this image. Try another photo.")
    with lock, db() as c:
        cur = c.execute("INSERT INTO analyses(ts,plant,result,healthy,conf) VALUES(?,?,?,?,?)", (iso(), res["plant"], res["condition"], int(res["healthy"]), res["confidence"]))
    return {"id": cur.lastrowid, **res}
@app.get("/api/disease/history", dependencies=[Depends(user)])
def disease_history():
    return [{"id": r["id"], "ts": r["ts"], "plant": r["plant"], "result": r["result"], "healthy": bool(r["healthy"]), "conf": r["conf"]} for r in db().execute("SELECT * FROM analyses ORDER BY id DESC LIMIT 50")]
class Feedback(BaseModel): id: int; correct: bool
@app.post("/api/disease/feedback", dependencies=[Depends(user)])
def feedback(b: Feedback):
    with lock, db() as c: c.execute("UPDATE analyses SET feedback=? WHERE id=?", (int(b.correct), b.id))

class Msg(BaseModel): role: str = Field(pattern="^(user|assistant)$"); text: str = Field(max_length=8000)   # past AI replies are sent back too and often exceed 1000
class ChatIn(BaseModel): messages: list[Msg] = Field(max_length=20); lang: str = "en"; context: bool = True
@app.post("/api/chat", dependencies=[Depends(user)])
def chat(b: ChatIn):
    ctx = None
    if b.context:
        r, s, d = kv_get("latest"), settings(), device_row()
        if r: ctx = (f"Soil moisture {r['moisture']}% (irrigation starts below {s['soil_start']}%), temperature {r['temperature']} °C, humidity {r['humidity']}%. "
                     f"Pump mode: {s['mode']}; pump running now: {bool(d and d['pump_on'])}. Reading taken {r['ts']}.")
    try: return {"reply": chatbot.reply([m.model_dump() for m in b.messages], b.lang if b.lang in ("en", "ml") else "en", ctx)}
    except chatbot.ChatNotConfigured as e: raise HTTPException(503, str(e))
    except Exception as e: print("chat error:", e); raise HTTPException(502, "The assistant is unavailable right now. Please try again.")

# ---------- serve the built frontend (single deploy) ----------
DIST = Path(__file__).parent.parent / "frontend" / "dist"
if DIST.exists(): app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
