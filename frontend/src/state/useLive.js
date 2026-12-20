import {useCallback,useEffect,useRef,useState} from 'react';
import {statusService} from '../services';
export const TONE={healthy:'ok',warning:'warn',critical:'bad',irrigating:'info',offline:'neutral'};
export const LABEL={healthy:'Optimal',warning:'Low',critical:'Critical',irrigating:'Irrigating',offline:'Offline'};
const notify=(title,body)=>{if(!('Notification' in window)||Notification.permission!=='granted')return;new Notification(title,{body,tag:'terra'})};
// Polls /api/status (every 5 s; every 1.5 s while a pump command is pending or the pump is running).
export function useLive(){
  const [d,setD]=useState(null),[down,setDown]=useState(false),prev=useRef(null);
  const load=useCallback(async()=>{try{setD(await statusService.get());setDown(false)}catch{setDown(true)}},[]);
  const fast=!!(d?.pump?.pending||d?.pump?.on),ms=fast?1500:5000;
  useEffect(()=>{load();const t=setInterval(load,ms);return()=>clearInterval(t)},[load,ms]);
  const online=!!d?.device.online&&!down,m=d?.sensors.moisture,t=d?.thresholds;
  const level=!d||!online?'offline':d.pump.on?'irrigating':m==null?'healthy':m<t.soil_critical?'critical':m<t.soil_start?'warning':'healthy';
  useEffect(()=>{if(!d)return;const p=prev.current;
    if(p&&p!==level){if(level==='critical')notify('Soil moisture critically low',`Moisture is ${Math.round(m)}%.`);if(level==='irrigating')notify('Pump started',d.pump.reason==='auto'?'Automatic irrigation is running.':'Manual irrigation is running.')}
    prev.current=level},[level]);
  return {loading:!d,down,online,level,tone:TONE[level],label:LABEL[level],sensors:d?.sensors,pump:d?.pump,device:d?.device,
    thresholds:t,unread:d?.unread||0,profile:d?.profile,refresh:load};
}
