import {useState} from 'react';
import {Droplets,Square} from 'lucide-react';
import {Panel,StatusBadge,Skel,Seg} from './ui';
import {irrigationService,settingsService} from '../services';
import {ago,stamp,num} from '../utils/format';

const WHY={auto:'automatic',manual:'manual'};
export function IrrigateButton({live,full}){
  const {pump,online}=live,[err,setErr]=useState(),[busy,setBusy]=useState(false);
  if(!pump) return null;
  const manual=pump.mode==='manual',pend=pump.pending==='run',blocked=!online||!manual||pump.on||pend||busy;
  const go=async()=>{setErr();setBusy(true);try{await irrigationService.run();await live.refresh()}catch(e){setErr(e.message)}setBusy(false)};
  const label=pend||busy?'Sending to device…':pump.on?'Pump running…':`Irrigate now (${pump.manual_run_s} s)`;
  return <div><button className="btn pri" style={full?{width:'100%'}:undefined} disabled={blocked} onClick={go}><Droplets size={15} style={{verticalAlign:-2,marginRight:6}}/>{label}</button>
    {!manual&&<p className="mut" style={{marginTop:8,fontSize:12}}>Switch to Manual mode to irrigate by hand.</p>}
    {!online&&manual&&<p className="mut" style={{marginTop:8,fontSize:12}}>Device offline — can't send commands.</p>}
    {err&&<p className="err" role="alert" style={{marginTop:8}}>{err}</p>}</div>}

export const StopButton=({live})=><button className="btn" onClick={()=>irrigationService.stop().then(live.refresh).catch(()=>{})}><Square size={13} style={{verticalAlign:-1,marginRight:6}}/>Stop pump</button>;

export function AlertBanner({live}){
  const {level,down,device,pump,sensors}=live,m=num(sensors?.moisture),manual=pump?.mode==='manual';
  if(down) return <div className="banner off" role="alert"><div><StatusBadge tone="neutral">No connection</StatusBadge><h3>Can't reach the Terra server</h3><p>Check your network. Readings below may be out of date.</p></div></div>;
  if(level==='offline') return <div className="banner off" role="alert"><div><StatusBadge tone="neutral">Device offline</StatusBadge><h3>Greenhouse controller is not reporting</h3><p>Last seen {ago(device?.last_seen)}. Commands can't be sent. Check power and Wi-Fi.</p></div></div>;
  if(level==='irrigating') return <div className="banner info" role="status"><div><StatusBadge tone="info">Irrigating</StatusBadge><h3>Pump is running ({WHY[pump.reason]||'…'})</h3><p>Soil moisture {m}%. {pump.reason==='manual'?`It stops by itself after ${pump.manual_run_s} seconds.`:'It stops when the target moisture is reached.'}</p></div><div className="bact"><StopButton live={live}/></div></div>;
  if(level==='critical') return <div className="banner crit" role="alert"><div><StatusBadge tone="bad">Critical</StatusBadge><h3>Soil is critically dry · {m}%</h3><p>{manual?'Pump is in manual mode — tap Irrigate now.':'Automatic irrigation will start shortly. If it doesn’t, check the water source and the pump.'}</p></div>{manual&&<div className="bact"><IrrigateButton live={live}/></div>}</div>;
  if(level==='warning'&&manual) return <div className="banner warn" role="status"><div><StatusBadge tone="warn">Low</StatusBadge><h3>Soil is getting dry · {m}%</h3><p>Pump is in manual mode.</p></div><div className="bact"><IrrigateButton live={live}/></div></div>;
  return null}

export function PumpPanel({live}){
  const {pump,thresholds:t,level,tone,label}=live,[err,setErr]=useState(),[busy,setBusy]=useState(false);
  if(!pump) return <Panel title="Irrigation"><Skel h={200}/></Panel>;
  const setMode=async mode=>{setErr();setBusy(true);try{const s=await settingsService.get();await settingsService.save({...s,mode});await live.refresh()}catch(e){setErr(e.message)}setBusy(false)};
  const lr=pump.last_run;
  return <Panel title="Pump control" right={<StatusBadge tone={pump.on?'info':'neutral'}>{pump.on?'Running':'Off'}</StatusBadge>}>
    <div className="lab">Mode</div><div style={{margin:'6px 0 14px'}}><Seg label="Irrigation mode" opts={[['auto','Automatic'],['manual','Manual']]} value={pump.mode} onChange={m=>!busy&&setMode(m)}/></div>
    {pump.mode==='auto'
      ?<p style={{color:'var(--text-primary)'}}>The controller waters by itself: it starts when soil moisture stays below <b>{t.soil_start}%</b> for 15 seconds, and stops at <b>{t.soil_stop}%</b> or after <b>{t.max_run_min} min</b>. At least <b>{t.min_gap_min} min</b> pass between automatic runs.</p>
      :<><p style={{color:'var(--text-primary)',marginBottom:14}}>The pump only runs when you press the button. Each press runs it for <b>{pump.manual_run_s} seconds</b>.</p><IrrigateButton live={live}/></>}
    {pump.on&&<div style={{marginTop:14}}><StopButton live={live}/></div>}
    {err&&<p className="err" role="alert" style={{marginTop:10}}>{err}</p>}
    <dl className="kv" style={{marginTop:18}}>{[['Soil moisture',num(live.sensors.moisture)+'%'],['Status',label],['Last run',lr?`${stamp(lr.ts)} · ${WHY[lr.reason]} · ${lr.seconds}s`:'None yet']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Panel>}
