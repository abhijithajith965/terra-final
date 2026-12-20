// Real HTTP services. API base comes from VITE_API_URL ('' = same origin, proxied to FastAPI in dev).
const API=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const KEY='terra.token';
const token=()=>{try{return localStorage.getItem(KEY)}catch{return null}};
const logout=()=>{try{localStorage.removeItem(KEY)}catch{}window.dispatchEvent(new Event('terra:logout'))};
async function req(path,{method='GET',body,anon=false}={}){
  const h={};if(token())h.Authorization='Bearer '+token();
  if(body&&!(body instanceof FormData)){h['Content-Type']='application/json';body=JSON.stringify(body)}
  let r;try{r=await fetch(API+path,{method,headers:h,body})}catch{throw Object.assign(new Error('Cannot reach the server'),{status:0})}
  if(r.status===401&&!anon){logout();throw Object.assign(new Error('Please sign in'),{status:401})}
  if(!r.ok){let m;try{m=(await r.json()).detail}catch{}throw Object.assign(new Error(m||`Request failed (${r.status})`),{status:r.status})}
  return r.status===204?null:r.json()}
const qs=o=>'?'+new URLSearchParams(o);
export const authService={has:()=>!!token(),logout,
  login:async pw=>{const r=await req('/api/login',{method:'POST',body:{password:pw},anon:true});localStorage.setItem(KEY,r.token)}};
export const statusService={get:()=>req('/api/status')};
export const sensorService={history:(metric,range)=>req('/api/sensors/history'+qs({metric,range}))};
export const analyticsService={summary:range=>req('/api/analytics'+qs({range}))};
export const deviceService={list:()=>req('/api/devices')};
export const alertService={list:()=>req('/api/alerts'),markRead:()=>req('/api/alerts/read',{method:'POST'})};
export const irrigationService={run:()=>req('/api/irrigation/run',{method:'POST'}),stop:()=>req('/api/irrigation/stop',{method:'POST'}),history:()=>req('/api/irrigation/history')};
export const settingsService={get:()=>req('/api/settings'),save:s=>req('/api/settings',{method:'PUT',body:s})};
export const chatService={send:(messages,lang,context)=>req('/api/chat',{method:'POST',body:{messages,lang,context}})};
export const plantHealthService={
  history:()=>req('/api/disease/history'),
  feedback:(id,correct)=>req('/api/disease/feedback',{method:'POST',body:{id,correct}}),
  // XHR so we can tell "upload finished" from "model is thinking" honestly.
  predict:(file,lang,onStep)=>new Promise((res,rej)=>{
    const fd=new FormData();fd.append('file',file);fd.append('lang',lang);
    const x=new XMLHttpRequest();x.open('POST',API+'/api/disease/predict');
    if(token())x.setRequestHeader('Authorization','Bearer '+token());
    onStep('Uploading');x.upload.onload=()=>onStep('Analyzing');
    x.onload=()=>{let j;try{j=JSON.parse(x.responseText)}catch{}
      if(x.status===401){logout();return rej(new Error('Please sign in'))}
      x.status>=200&&x.status<300?res(j):rej(new Error(j?.detail||`Analysis failed (${x.status})`))};
    x.onerror=()=>rej(new Error('Cannot reach the server'));x.send(fd)})};
