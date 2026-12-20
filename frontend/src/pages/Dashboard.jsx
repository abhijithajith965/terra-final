import {Panel,StatusBadge,MoistureGauge,Range,EnvChart,AlertList,Skel} from '../components/ui';
import {AlertBanner,IrrigateButton,StopButton} from '../components/Irrigation';
import {useAsync} from '../state/useAsync';
import {alertService} from '../services';
import {ago,stamp,greeting,num} from '../utils/format';

const SUM={healthy:'Your growing conditions look good.',warning:'Soil moisture is getting low.',critical:'Soil is critically dry.',irrigating:'Irrigation is running now.',offline:'The controller is not reporting.'};
export default function Dashboard({live,go}){
  const alerts=useAsync(alertService.list,[live.unread]);
  if(live.loading) return <div className="stack"><Skel h={70}/><Skel h={170}/><Skel h={280}/></div>;
  const {sensors:s,thresholds:t,pump,level,tone,label,device,profile}=live,tmpOk=s.temperature>=20&&s.temperature<=30,humOk=s.humidity>=50&&s.humidity<=80,auto=pump.mode==='auto';
  return <div className="stack">
    <div className="hello"><div><h2>{greeting()}, {profile?.name||'there'}</h2><p>{SUM[level]}</p></div><small>Last synced {ago(device.last_seen)} · {device.name}</small></div>
    <AlertBanner live={live}/>
    <section className="kpis" aria-label="Current readings">
      <Panel className="hero"><div className="lab">Soil moisture</div><div className="big"><span key={s.moisture}>{num(s.moisture)}</span><em>%</em><StatusBadge tone={tone}>{label}</StatusBadge></div>
        <MoistureGauge value={s.moisture} dry={t.soil_start} crit={t.soil_critical}/>
        <p className="note">Irrigation starts below <b>{t.soil_start}%</b> and stops at <b>{t.soil_stop}%</b>.</p></Panel>
      <Panel className="kpi"><div className="lab">Temperature</div><div className="big sm">{num(s.temperature,1)}<em>°C</em></div><StatusBadge tone={s.temperature==null?'neutral':tmpOk?'ok':'warn'}>{s.temperature==null?'No data':tmpOk?'Optimal':'Out of range'}</StatusBadge><Range v={s.temperature} min={15} max={40} lo={20} hi={30}/></Panel>
      <Panel className="kpi"><div className="lab">Humidity</div><div className="big sm">{num(s.humidity)}<em>%</em></div><StatusBadge tone={s.humidity==null?'neutral':humOk?'ok':'warn'}>{s.humidity==null?'No data':humOk?'Normal':'Out of range'}</StatusBadge><Range v={s.humidity} min={20} max={100} lo={50} hi={80}/></Panel>
      <Panel className="kpi"><div className="lab">Irrigation pump</div><div className="big sm">{pump.on?'ON':'OFF'}</div><StatusBadge tone={pump.on?'info':'neutral'}>{auto?'Automatic':'Manual'} mode</StatusBadge><small style={{display:'block'}}>{pump.last_run?`Last run ${ago(pump.last_run.ts)}`:'No runs yet'}</small></Panel>
    </section>
    <section className="row2"><EnvChart thresholds={t}/>
      <Panel title="Irrigation" right={<button className="lnk" onClick={()=>go('irrigation')}>Details</button>}>
        {auto?<p style={{color:'var(--text-primary)'}}>Automatic mode is on. The pump waters by itself when moisture drops below {t.soil_start}%.</p>
          :<><p style={{color:'var(--text-primary)',marginBottom:14}}>Manual mode. Press to run the pump for {pump.manual_run_s} seconds.</p><IrrigateButton live={live} full/></>}
        {pump.on&&<div style={{marginTop:12}}><StopButton live={live}/></div>}
        <div className="ctl" style={{marginTop:14}}><button className="btn" onClick={()=>go('plant')}>Analyze a plant</button><button className="btn" onClick={()=>go('assistant')}>Ask the assistant</button></div></Panel></section>
    <section className="row2 eq">
      <Panel title="Recent alerts" right={<button className="lnk" onClick={()=>go('alerts')}>View all</button>}><AlertList items={alerts?.slice(0,4)}/></Panel>
      <Panel title="Device" right={<StatusBadge tone={live.online?'ok':'neutral'}>{live.online?'Online':'Offline'}</StatusBadge>}><dl className="kv"><div><dt>Name</dt><dd>{device.name}</dd></div><div><dt>Last synced</dt><dd>{ago(device.last_seen)}</dd></div><div><dt>Signal</dt><dd>{device.rssi!=null?device.rssi+' dBm':'—'}</dd></div></dl></Panel>
    </section></div>}
