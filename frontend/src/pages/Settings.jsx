import {useEffect,useState} from 'react';
import {Panel,Skel,ErrorState,Seg} from '../components/ui';
import {settingsService,authService,USE_MOCK} from '../services';
import {num} from '../utils/format';

export default function Settings({live}){
  const [s,setS]=useState(),[err,setErr]=useState(),[msg,setMsg]=useState(),[perm,setPerm]=useState('Notification' in window?Notification.permission:'unsupported');
  const load=()=>settingsService.get().then(setS).catch(e=>setErr(e.message));
  useEffect(()=>{load()},[]);
  if(err&&!s) return <ErrorState text={err} onRetry={()=>{setErr();load()}}/>;
  if(!s) return <Skel h={300}/>;
  const set=(k,v)=>{setMsg();setS(p=>({...p,[k]:v}))},n=k=>+s[k];
  const bad=!(n('soil_critical')>0&&n('soil_critical')<n('soil_start')&&n('soil_start')<n('soil_stop')&&n('soil_stop')<=100)?'Needs: Critical < Start < Stop, and Stop must be 100 or less.':
    !(n('max_run_min')>=1&&n('max_run_min')<=60)?'Max run time must be between 1 and 60 minutes.':
    !(n('min_gap_min')>=0&&n('min_gap_min')<=1440)?'Minimum gap must be between 0 and 1440 minutes.':
    !(n('moisture_dry_raw')>n('moisture_wet_raw'))?'Dry raw value must be greater than wet raw value.':null;
  const save=async()=>{try{setS(await settingsService.save(s));setMsg('Saved. The controller picks it up within a few seconds.');live.refresh()}catch(e){setMsg(e.message)}};
  const ask=async()=>setPerm(await Notification.requestPermission());
  const inp=(k,label,hint,step=1)=><label key={k}>{label}<input className="inp" type="number" step={step} value={s[k]} onChange={e=>set(k,e.target.value)}/>{hint&&<small>{hint}</small>}</label>;
  const sn=live.sensors||{};
  return <div className="stack">
    <section className="row2 eq">
      <Panel title="Irrigation mode"><div style={{marginBottom:14}}><Seg label="Irrigation mode" opts={[['auto','Automatic'],['manual','Manual']]} value={s.mode} onChange={v=>set('mode',v)}/></div>
        <p className="mut">{s.mode==='auto'?'The controller turns the pump on and off by itself using the rules on the right.':'The pump never starts by itself. Use the “Irrigate now” button (runs 5 seconds).'}</p></Panel>
      <Panel title="Automatic irrigation rules"><div className="form">{inp('soil_start','Start below (%)','Pump starts when moisture stays below this for 15 s.')}{inp('soil_stop','Stop at (%)','Pump stops when moisture reaches this.')}{inp('soil_critical','Critical below (%)','Raises a critical alert and notification.')}{inp('max_run_min','Max run time (min)','Safety limit for one automatic run.')}{inp('min_gap_min','Min gap between runs (min)','Prevents over-watering.')}</div></Panel></section>
    <section className="row2 eq">
      <Panel title="Soil sensor calibration"><div className="form">{inp('moisture_dry_raw','Raw value in AIR (dry)','Hold the probe in air.')}{inp('moisture_wet_raw','Raw value in WATER (wet)','Dip up to the line only.')}</div>
        <p className="mut" style={{marginBottom:8}}>Live raw value: <b style={{color:'var(--text-primary)'}}>{num(sn.moisture_raw)}</b> → {num(sn.moisture)}%{sn.soil_d0_dry!=null&&<> · module D0 says <b style={{color:'var(--text-primary)'}}>{sn.soil_d0_dry?'DRY':'WET'}</b></>}</p>
        <div className="ctl"><button className="btn" disabled={sn.moisture_raw==null} onClick={()=>set('moisture_dry_raw',sn.moisture_raw)}>Use as “dry”</button><button className="btn" disabled={sn.moisture_raw==null} onClick={()=>set('moisture_wet_raw',sn.moisture_raw)}>Use as “wet”</button></div></Panel>
      <Panel title="Notifications & profile"><div className="form">
        <label>Your name<input className="inp" value={s.name} maxLength={40} onChange={e=>set('name',e.target.value)}/></label>
        <label>Telegram chat ID (optional)<input className="inp" value={s.telegram_chat_id} onChange={e=>set('telegram_chat_id',e.target.value)} placeholder="e.g. 123456789"/><small>Alerts on your phone even when the dashboard is closed. See docs.</small></label></div>
        <p className="mut" style={{marginBottom:8}}>Browser notifications: <b style={{color:'var(--text-primary)'}}>{perm}</b></p>
        {perm==='default'&&<button className="btn" onClick={ask}>Enable browser notifications</button>}
        {perm==='denied'&&<small>Blocked in the browser — allow notifications for this site in its settings.</small>}
        {perm==='unsupported'&&<small>Not available here. Browsers only allow notifications on https:// or localhost — use Telegram on a local network.</small>}</Panel></section>
    <div className="bact">{bad&&<p className="err" role="alert">{bad}</p>}<button className="btn pri" disabled={!!bad} onClick={save}>Save changes</button>{msg&&<span role="status" className="mut">{msg}</span>}{!USE_MOCK&&<button className="btn" onClick={authService.logout}>Sign out</button>}</div></div>}
