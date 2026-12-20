// In-browser fake backend for demos. Same shapes as the real API (see docs/HARDWARE_AND_API.md).
import {series,prediction,healthy,chat} from '../data/mock';
const wait=(v,ms=300)=>new Promise(r=>setTimeout(()=>r(typeof v==='function'?v():v),ms));
const iso=ms=>new Date(Date.now()-ms).toISOString();
const SC={healthy:{m:42,online:true},warning:{m:28,online:true},critical:{m:15,online:true},irrigating:{m:26,online:true},offline:{m:42,online:false}};
let scenario='healthy',read=false,pumpUntil=0,pending=null,runs=[{id:3,ts:iso(7*3600e3),reason:'auto',seconds:312},{id:2,ts:iso(31*3600e3),reason:'manual',seconds:5},{id:1,ts:iso(55*3600e3),reason:'auto',seconds:287}];
let settings={name:'Farmer',mode:'auto',soil_start:30,soil_stop:35,soil_critical:20,max_run_min:10,min_gap_min:120,moisture_dry_raw:3200,moisture_wet_raw:1400,telegram_chat_id:''};
const pumpOn=()=>scenario==='irrigating'||Date.now()<pumpUntil;
export const mockControl={get:()=>scenario,set:k=>{scenario=k;pumpUntil=0;pending=null}};
const alerts=()=>[
  ...(scenario==='critical'?[{id:9,level:'critical',text:'Soil moisture critically low (15%)',ts:iso(2*60e3),read}]:[]),
  {id:3,level:'resolved',text:'Soil moisture back to normal (41%)',ts:iso(7*3600e3),read:true},
  {id:2,level:'info',text:'Pump command (run): started',ts:iso(31*3600e3),read:true},
  {id:1,level:'info',text:'Device reconnected',ts:iso(50*3600e3),read:true}];
const err=m=>Promise.reject(Object.assign(new Error(m),{status:409}));
export const authService={has:()=>true,login:async()=>{},logout:()=>{}};
export const statusService={get:()=>wait(()=>{const s=SC[scenario],on=pumpOn(),m=on&&scenario!=='irrigating'?Math.min(60,s.m+12):s.m;
  return {device:{id:'ESP32-GHA-4F2C',name:'ESP32 — Greenhouse A',online:s.online,last_seen:iso(s.online?3e3:15*60e3),rssi:-58,firmware:'2.0.0'},
    sensors:{moisture:m,moisture_raw:Math.round(3200-(m/100)*1800),soil_d0_dry:m<settings.soil_start,temperature:28.4,humidity:71},
    pump:{on:on&&s.online,reason:on?(settings.mode==='auto'?'auto':'manual'):null,mode:settings.mode,pending,last_run:runs[0],manual_run_s:5},
    thresholds:{soil_start:settings.soil_start,soil_stop:settings.soil_stop,soil_critical:settings.soil_critical,max_run_min:settings.max_run_min,min_gap_min:settings.min_gap_min},
    unread:alerts().filter(a=>!a.read).length,profile:{name:settings.name}}},150)};
export const irrigationService={
  run:()=>settings.mode!=='manual'?err('Switch to Manual mode to irrigate by hand'):!SC[scenario].online?err('Device is offline — cannot send a command'):pumpOn()?err('Pump is already running'):
    wait(()=>{pending='run';setTimeout(()=>{pending=null;pumpUntil=Date.now()+5000;setTimeout(()=>runs.unshift({id:Date.now(),ts:iso(0),reason:'manual',seconds:5}),5000)},1500);return {ok:true}}),
  stop:()=>wait(()=>{pumpUntil=0;if(scenario==='irrigating')scenario='healthy';return {ok:true}}),
  history:()=>wait(()=>[...runs])};
export const sensorService={history:(m,r)=>wait(()=>series(m,r,{moisture:SC[scenario].m,temperature:28.4,humidity:71}),300)};
export const analyticsService={summary:r=>wait(()=>({moisture:36.8,temperature:27.9,humidity:69,cycles:r==='24H'?2:r==='7D'?9:31,water_s:r==='24H'?610:r==='7D'?2480:9100,
  daily:(r==='24H'?Array.from({length:12},(_,i)=>String(i*2).padStart(2,'0')+':00'):['Mon','Tue','Wed','Thu','Fri','Sat','Sun']).map((k,i)=>({k,c:(i*5)%3}))}))};
export const deviceService={list:()=>wait(()=>{const s=SC[scenario];return [{id:'ESP32-GHA-4F2C',name:'ESP32 — Greenhouse A',online:s.online,last_seen:iso(s.online?3e3:15*60e3),rssi:-58,firmware:'2.0.0',connection:'Wi-Fi · HTTP(S)',
  sensors:[{name:'Soil moisture',part:'Moisture module (A0 + D0)',pin:'GPIO34 / GPIO27',ok:true},{name:'Temperature',part:'DHT20 (I2C)',pin:'GPIO21 SDA / GPIO22 SCL',ok:true},{name:'Humidity',part:'DHT20 (I2C)',pin:'GPIO21 SDA / GPIO22 SCL',ok:true},{name:'Pump relay',part:'1-ch relay module',pin:'GPIO26',ok:true}]}]})};
export const alertService={list:()=>wait(alerts),markRead:()=>wait(()=>{read=true})};
export const settingsService={get:()=>wait(()=>({...settings})),save:s=>wait(()=>{settings={...settings,...s};return {...settings}})};
export const plantHealthService={
  history:()=>wait([{id:3,ts:iso(11*3600e3),plant:'Tomato',result:'Early Blight',healthy:false,conf:91.7},{id:2,ts:iso(35*3600e3),plant:'Pepper',result:'Healthy',healthy:true,conf:96.2},{id:1,ts:iso(5*86400e3),plant:'Tomato',result:'Leaf Mold',healthy:false,conf:88.4}]),
  predict:async(file,lang,onStep)=>{onStep('Uploading');await wait(0,700);onStep('Analyzing');await wait(0,1200);return /healthy/i.test(file.name)?healthy:prediction},
  feedback:()=>wait(null,150)};
export const chatService={send:async(_m,lang)=>{await wait(0,900);return {reply:chat[lang]||chat.en}}};
