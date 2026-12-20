/*
  Terra — ESP32 controller: soil moisture module (A0 + D0) + DHT20 (I2C) + irrigation pump relay

  WHAT IT DOES
  • Reads soil moisture (module A0 analog, plus D0 digital) and temperature/humidity (DHT20 over I2C).
  • Every 5 s it POSTs the readings to the Terra server. The server's reply carries back:
      - the settings (mode auto/manual, start/stop %, limits, calibration)   -> cached in flash
      - an optional command (manual "Irrigate now" = run 5 s, or "stop")
  • AUTO mode: the ESP32 itself turns the pump ON when soil < start % (for 15 s continuously) and OFF at stop %,
    after max run time, or if the sensor fails. It keeps working even if Wi-Fi/server is down.
  • MANUAL mode: pump only runs when you press "Irrigate now" in the UI -> runs for 5 s, then stops by itself.
  • Pump safety (all enforced HERE on the device, never by the network):
      pump is OFF at boot · hard cap on any single run · min gap between auto runs · no auto run with a bad sensor
      · a manual run ends on the ESP32's own timer even if Wi-Fi drops.

  LIBRARIES (Arduino IDE > Library Manager): only "ArduinoJson" v7 (Benoit Blanchon). The DHT20 is read directly over I2C (Wire is built in).
  BOARD: "ESP32 Dev Module"  (works with Arduino-ESP32 core 2.x and 3.x)
*/
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <Preferences.h>
#include <esp_task_wdt.h>

// ================= EDIT THESE =================
const char* WIFI_SSID  = "Keralavision2021";
const char* WIFI_PASS  = "ABCD1234";
// Local PC/Raspberry Pi on the same Wi-Fi:  http://192.168.1.50:8000/api/device/ingest   (use your computer's LAN IP, NOT localhost)
const char* API_URL    = "http://192.168.1.9:8000/api/device/ingest";
const char* DEVICE_KEY = "esp32dev";
const char* DEVICE_ID  = "ESP32-GHA-4F2C";
#define RELAY_ACTIVE_LOW 1      // most 1-channel relay modules switch ON when the pin is LOW. Set 0 if yours is active-HIGH.
#define TLS_INSECURE     0      // only for https:// tests on a trusted network; for production use tls.setCACert(...)
// ==============================================

#define FW_VERSION "2.1.0"
// ---------------- PINOUT (ESP32 DevKit v1) ----------------
//  Soil module  A0  -> GPIO34   (ADC1, input-only: works with Wi-Fi on)
//  Soil module  D0  -> GPIO27   (comparator output; optional extra signal)
//  Soil module  VCC -> 3V3      GND -> GND      (power it from 3V3, NOT 5V: A0 must never exceed 3.3 V)
//  DHT20        SDA -> GPIO21   SCL -> GPIO22   VCC -> 3V3   GND -> GND
//  Relay module IN  -> GPIO26   VCC -> VIN (5 V)   GND -> GND   (pump goes through relay COM + NO, own power supply)
#define PIN_SOIL    34
#define PIN_SOIL_D0 27
#define PIN_SDA     21
#define PIN_SCL     22
#define PIN_RELAY   26
#define PIN_LED     2
// Most LM393 moisture modules drive D0 HIGH when the soil is DRY (below the trim-pot threshold). Use 0 if yours is the opposite.
#define D0_HIGH_MEANS_DRY 1

#define RELAY_ON  (RELAY_ACTIVE_LOW ? LOW  : HIGH)
#define RELAY_OFF (RELAY_ACTIVE_LOW ? HIGH : LOW)

const uint32_t POST_EVERY_MS    = 5000;
const uint32_t HARD_MAX_PUMP_MS = 15UL * 60UL * 1000UL;   // absolute cap for ANY run, whatever the server says
const uint32_t AUTO_CONFIRM_MS  = 15000;                  // soil must stay below "start" this long before auto-irrigation starts
const uint16_t MAX_CMD_RUN_S    = 10;                     // longest manual run the device will accept from a command

enum Reason : uint8_t { R_NONE = 0, R_AUTO = 1, R_MANUAL = 2 };
const char* reasonStr(uint8_t r) { return r == R_AUTO ? "auto" : r == R_MANUAL ? "manual" : ""; }

struct Cfg {                    // POD -> stored as a blob in flash
  bool valid = false, autoMode = false;
  float start = 30, stop = 35;
  uint32_t maxRunS = 600, minGapS = 7200;
  int dryRaw = 3200, wetRaw = 1400;
};
struct LastRun { uint32_t seq = 0; uint8_t reason = R_NONE; uint32_t sec = 0; };
struct CmdIn   { bool has = false; uint32_t id = 0; uint8_t type = 0; uint16_t sec = 0; };   // type 1=run 2=stop

// ---- state shared between the two tasks (protect with mtx) ----
SemaphoreHandle_t mtx;
Cfg cfg; LastRun lastRun; CmdIn cmdIn;
int   soilRaw = -1; bool soilOk = false; float soilPct = NAN; bool soilD0Dry = false;
float tempC = NAN, hum = NAN;
bool  pumpOn = false; uint8_t pumpReason = R_NONE;
uint32_t ackId = 0; char ackResult[48] = "";
uint32_t lastCmdId = 0;

// ---- loop-task only ----
uint8_t climateFails = 0;
Preferences pCfg, pRun;          // separate instances: one per task
uint32_t pumpStartMs = 0, pumpMaxMs = 0, belowSinceMs = 0, lastEndMs = 0;
bool everRan = false;
uint32_t tSoil = 0, tDht = 0;

#define LOCK()   xSemaphoreTake(mtx, portMAX_DELAY)
#define UNLOCK() xSemaphoreGive(mtx)

// ---------------- pump ----------------
void pumpStartNow(uint8_t reason, uint32_t maxMs) {
  digitalWrite(PIN_RELAY, RELAY_ON);
  pumpStartMs = millis(); pumpMaxMs = maxMs;
  LOCK(); pumpOn = true; pumpReason = reason; UNLOCK();
  Serial.printf("PUMP ON (%s) for max %lu s\n", reasonStr(reason), (unsigned long)(maxMs / 1000));
}
void pumpStopNow(const char* why) {
  digitalWrite(PIN_RELAY, RELAY_OFF);
  uint32_t now = millis(), sec = (now - pumpStartMs + 500) / 1000;
  LOCK();
  uint8_t r = pumpReason; pumpOn = false; pumpReason = R_NONE;
  lastRun.seq = pRun.getUInt("seq", 0) + 1; lastRun.reason = r; lastRun.sec = sec;
  UNLOCK();
  pRun.putUInt("seq", lastRun.seq);
  if (r == R_AUTO) { lastEndMs = now; everRan = true; }          // min-gap applies between AUTO runs only
  Serial.printf("PUMP OFF (%s) after %lu s — %s\n", reasonStr(r), (unsigned long)sec, why);
}

void pumpLogic(uint32_t now) {
  LOCK(); Cfg c = cfg; bool on = pumpOn; uint8_t r = pumpReason; bool ok = soilOk; float pct = soilPct; UNLOCK();
  if (on) {
    uint32_t el = now - pumpStartMs;
    if (el >= HARD_MAX_PUMP_MS)               return pumpStopNow("hard cap");
    if (el >= pumpMaxMs)                      return pumpStopNow(r == R_MANUAL ? "manual run finished" : "max run time");
    if (r == R_AUTO) {
      if (!c.valid || !c.autoMode)            return pumpStopNow("mode changed");
      if (!ok)                                return pumpStopNow("soil sensor fault");
      if (pct >= c.stop)                      return pumpStopNow("target moisture reached");
    }
    return;
  }
  if (c.valid && c.autoMode && ok && pct < c.start) {
    if (!belowSinceMs) belowSinceMs = now ? now : 1;
    bool waited = now - belowSinceMs >= AUTO_CONFIRM_MS;
    bool gapOk  = !everRan || (now - lastEndMs) >= c.minGapS * 1000UL;
    if (waited && gapOk) { pumpStartNow(R_AUTO, c.maxRunS * 1000UL); belowSinceMs = 0; }
  } else belowSinceMs = 0;
}

// Commands from the server are validated HERE (mode, pump state) before anything happens.
void handleCommand() {
  LOCK(); CmdIn cm = cmdIn; cmdIn.has = false; Cfg c = cfg; bool on = pumpOn; UNLOCK();
  if (!cm.has) return;
  const char* res;
  if (cm.type == 2)               { if (on) { pumpStopNow("stop command"); res = "stopped"; } else res = "pump already off"; }
  else if (cm.type == 1) {
    if (!c.valid)                 res = "ignored: no config yet";
    else if (c.autoMode)          res = "ignored: device is in auto mode";
    else if (on)                  res = "ignored: pump already running";
    else { uint16_t s = cm.sec < 1 ? 1 : (cm.sec > MAX_CMD_RUN_S ? MAX_CMD_RUN_S : cm.sec); pumpStartNow(R_MANUAL, s * 1000UL); res = "started"; }
  } else res = "ignored: unknown command";
  Serial.printf("CMD %lu -> %s\n", (unsigned long)cm.id, res);
  pRun.putUInt("lastCmd", cm.id);
  LOCK(); lastCmdId = cm.id; ackId = cm.id; strlcpy(ackResult, res, sizeof ackResult); UNLOCK();
}

// ---------------- sensors ----------------
void readSoil() {
  long s = 0; for (int i = 0; i < 8; i++) { s += analogRead(PIN_SOIL); delay(2); }
  int raw = s / 8;
  bool d0 = digitalRead(PIN_SOIL_D0) == (D0_HIGH_MEANS_DRY ? HIGH : LOW);
  LOCK();
  soilRaw = raw; soilD0Dry = d0;
  soilOk = (raw >= 300 && raw <= 4050 && cfg.dryRaw > cfg.wetRaw);   // floating/disconnected A0 reads ~0 or ~4095
  if (soilOk) { float p = (float)(cfg.dryRaw - raw) / (cfg.dryRaw - cfg.wetRaw) * 100.0f; soilPct = p < 0 ? 0 : (p > 100 ? 100 : p); }
  else soilPct = NAN;
  UNLOCK();
}

// ---- DHT20 (I2C address 0x38) ----
#define DHT20_ADDR 0x38
static uint8_t crc8(const uint8_t* d, int n) {                      // poly 0x31, init 0xFF (DHT20 datasheet)
  uint8_t c = 0xFF;
  for (int i = 0; i < n; i++) { c ^= d[i]; for (int b = 0; b < 8; b++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x31) : (uint8_t)(c << 1); }
  return c;
}
static void dht20Begin() {
  delay(100);                                                       // sensor needs >=100 ms after power-up
  Wire.beginTransmission(DHT20_ADDR); Wire.write(0x71);
  if (Wire.endTransmission() != 0) return;
  if (Wire.requestFrom((uint8_t)DHT20_ADDR, (uint8_t)1) != 1) return;
  uint8_t st = Wire.read();
  if ((st & 0x18) != 0x18) {                                        // not calibrated -> re-initialise registers (datasheet)
    const uint8_t regs[3] = {0x1B, 0x1C, 0x1E};
    for (uint8_t r : regs) { Wire.beginTransmission(DHT20_ADDR); Wire.write(r); Wire.write((uint8_t)0x00); Wire.write((uint8_t)0x00); Wire.endTransmission(); delay(10); }
  }
}
static bool dht20Read(float& t, float& h) {
  Wire.beginTransmission(DHT20_ADDR); Wire.write(0xAC); Wire.write(0x33); Wire.write((uint8_t)0x00);   // trigger a measurement
  if (Wire.endTransmission() != 0) return false;
  delay(80);
  uint8_t b[7]; bool ready = false;
  for (int i = 0; i < 5 && !ready; i++) {
    if (Wire.requestFrom((uint8_t)DHT20_ADDR, (uint8_t)7) != 7) return false;
    for (int k = 0; k < 7; k++) b[k] = Wire.read();
    if (!(b[0] & 0x80)) ready = true; else delay(10);               // bit 7 = busy
  }
  if (!ready || crc8(b, 6) != b[6]) return false;
  uint32_t rh = ((uint32_t)b[1] << 12) | ((uint32_t)b[2] << 4) | (b[3] >> 4);
  uint32_t rt = ((uint32_t)(b[3] & 0x0F) << 16) | ((uint32_t)b[4] << 8) | b[5];
  h = rh * 100.0f / 1048576.0f; t = rt * 200.0f / 1048576.0f - 50.0f;
  return h >= 0 && h <= 100 && t >= -40 && t <= 85;                 // reject garbage
}
void readClimate() {
  float t = NAN, h = NAN;
  if (!dht20Read(t, h)) {
    t = h = NAN;
    if (++climateFails >= 5) { climateFails = 0; Wire.end(); Wire.begin(PIN_SDA, PIN_SCL); dht20Begin(); }   // recover a stuck bus
  } else climateFails = 0;
  LOCK(); tempC = t; hum = h; UNLOCK();           // NaN = sensor fault; reported as null
}

// ---------------- networking (runs on core 0, can never block the pump) ----------------
bool postOnce() {
  JsonDocument d;
  LOCK();
  d["device_id"] = DEVICE_ID; d["fw"] = FW_VERSION; d["rssi"] = WiFi.RSSI();
  if (soilOk) d["moisture_raw"] = soilRaw; else d["moisture_raw"] = nullptr;
  d["soil_d0_dry"] = soilD0Dry;
  if (!isnan(tempC)) d["temperature"] = roundf(tempC * 10) / 10; else d["temperature"] = nullptr;
  if (!isnan(hum))   d["humidity"]    = roundf(hum * 10) / 10;   else d["humidity"] = nullptr;
  d["pump_on"] = pumpOn; if (pumpOn) d["pump_reason"] = reasonStr(pumpReason);
  if (lastRun.seq) { JsonObject o = d["last_run"].to<JsonObject>(); o["seq"] = lastRun.seq; o["reason"] = reasonStr(lastRun.reason); o["sec"] = lastRun.sec; }
  uint32_t sentAck = ackId;
  if (sentAck) { d["cmd_ack"] = sentAck; d["cmd_result"] = ackResult; }
  UNLOCK();
  String body; serializeJson(d, body);

  WiFiClientSecure tls; WiFiClient plain;
  bool useTls = strncmp(API_URL, "https", 5) == 0;
#if TLS_INSECURE
  tls.setInsecure();
#endif
  HTTPClient http; http.setTimeout(4000);
  if (!http.begin(useTls ? (WiFiClient&)tls : plain, API_URL)) return false;
  http.addHeader("Content-Type", "application/json"); http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.POST(body);
  String resp = code == 200 ? http.getString() : "";
  http.end();
  Serial.printf("POST -> %d\n", code);
  if (code != 200) return false;

  JsonDocument r;
  if (deserializeJson(r, resp)) return true;
  LOCK(); if (ackId == sentAck) ackId = 0; UNLOCK();           // server has seen our acknowledgement

  JsonObjectConst c = r["config"];
  if (!c.isNull()) {
    Cfg n; n.valid = true; n.autoMode = strcmp(c["mode"] | "manual", "auto") == 0;
    n.start = c["start"] | 30.0f; n.stop = c["stop"] | 35.0f;
    n.maxRunS = c["max_run_s"] | 600; n.minGapS = c["min_gap_s"] | 7200;
    n.dryRaw = c["dry_raw"] | 3200; n.wetRaw = c["wet_raw"] | 1400;
    if (n.stop > 100) n.stop = 100;
    if (n.maxRunS > HARD_MAX_PUMP_MS / 1000) n.maxRunS = HARD_MAX_PUMP_MS / 1000;
    LOCK(); bool changed = memcmp(&n, &cfg, sizeof n) != 0; if (changed) cfg = n; UNLOCK();
    if (changed) { pCfg.putBytes("cfg", &n, sizeof n); Serial.printf("CONFIG updated: %s start=%.0f stop=%.0f\n", n.autoMode ? "AUTO" : "MANUAL", n.start, n.stop); }
  }
  JsonObjectConst k = r["command"];
  if (!k.isNull()) {
    uint32_t id = k["id"] | 0; int ttl = k["ttl_s"] | 0;
    LOCK();
    if (id && id != lastCmdId && !cmdIn.has && ttl > 0) {      // new, still-fresh command
      cmdIn.has = true; cmdIn.id = id; cmdIn.sec = k["seconds"] | 0;
      cmdIn.type = strcmp(k["type"] | "", "run") == 0 ? 1 : strcmp(k["type"] | "", "stop") == 0 ? 2 : 0;
    }
    UNLOCK();
  }
  return true;
}

void netTask(void*) {
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(WIFI_SSID, WIFI_PASS);
  uint32_t lastTry = millis();
  for (;;) {
    if (WiFi.status() != WL_CONNECTED) {
      if (millis() - lastTry > 10000) { WiFi.disconnect(); WiFi.begin(WIFI_SSID, WIFI_PASS); lastTry = millis(); }
      vTaskDelay(500 / portTICK_PERIOD_MS); continue;
    }
    if (postOnce()) { digitalWrite(PIN_LED, HIGH); vTaskDelay(100 / portTICK_PERIOD_MS); digitalWrite(PIN_LED, LOW); }
    vTaskDelay(POST_EVERY_MS / portTICK_PERIOD_MS);
  }
}

// ---------------- Arduino entry points ----------------
void setup() {
  pinMode(PIN_RELAY, OUTPUT); digitalWrite(PIN_RELAY, RELAY_OFF);       // pump OFF first, always
  pinMode(PIN_LED, OUTPUT); pinMode(PIN_SOIL_D0, INPUT);
  Serial.begin(115200);
  analogReadResolution(12); analogSetPinAttenuation(PIN_SOIL, ADC_11db);
  Wire.begin(PIN_SDA, PIN_SCL); Wire.setClock(100000); Wire.setTimeOut(50);
  dht20Begin();
  mtx = xSemaphoreCreateMutex();
  pCfg.begin("tcfg", false); pRun.begin("trun", false);
  Cfg saved; if (pCfg.getBytes("cfg", &saved, sizeof saved) == sizeof saved) { cfg = saved; Serial.println("Loaded saved config"); }
  lastRun.seq = 0; lastCmdId = pRun.getUInt("lastCmd", 0);               // never replay an old command after a reboot
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  esp_task_wdt_config_t wdt = { .timeout_ms = 30000, .idle_core_mask = 0, .trigger_panic = true };
  esp_task_wdt_reconfigure(&wdt);
#else
  esp_task_wdt_init(30, true);
#endif
  esp_task_wdt_add(NULL);                                                // reboot (pump goes OFF) if the main loop ever hangs
  xTaskCreatePinnedToCore(netTask, "net", 12288, NULL, 1, NULL, 0);
}

void loop() {
  esp_task_wdt_reset();
  uint32_t now = millis();
  if (now - tSoil >= 1000) { tSoil = now; readSoil(); }
  if (now - tDht  >= 3000) { tDht  = now; readClimate(); }
  handleCommand();
  pumpLogic(millis());
  delay(50);
}
