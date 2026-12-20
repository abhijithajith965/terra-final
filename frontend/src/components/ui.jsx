import {useEffect,useState} from 'react';
import {AreaChart,Area,XAxis,YAxis,CartesianGrid,Tooltip,ReferenceLine,ReferenceDot,ResponsiveContainer} from 'recharts';
import {sensorService} from '../services';
import {useAsync} from '../state/useAsync';
import {METRICS} from '../data/mock';
import {axis,stamp} from '../utils/format';

export const Panel=({title,right,className='',children})=><section className={'panel '+className}>{title&&<header className="ph"><h3>{title}</h3>{right}</header>}<div className="pb">{children}</div></section>;
export const StatusBadge=({tone='ok',children})=><span className={'badge '+tone}><i/>{children}</span>;
export const Skel=({h=16,w='100%'})=><div className="skel" style={{height:h,width:w}}/>;
export const EmptyState=({title,text,action,onAction})=><div className="empty"><b>{title}</b><p>{text}</p>{action&&<button className="btn" onClick={onAction}>{action}</button>}</div>;
export const ErrorState=({text='Something went wrong.',onRetry})=><div className="empty" role="alert"><b>Couldn't load this</b><p>{text}</p>{onRetry&&<button className="btn" onClick={onRetry}>Try again</button>}</div>;
export const Seg=({opts,value,onChange,label})=><div className="seg" role="tablist" aria-label={label}>{opts.map(o=>{const [k,l]=Array.isArray(o)?o:[o,o];return <button key={k} role="tab" aria-selected={value===k} onClick={()=>onChange(k)}>{l}</button>})}</div>;

export const Range=({v,min,max,lo,hi})=>{const p=x=>Math.min(100,Math.max(0,(x-min)/(max-min)*100));
  return <div className="range"><div className="zone" style={{left:p(lo)+'%',width:p(hi)-p(lo)+'%'}}/>{v!=null&&<div className="gmark" style={{left:p(v)+'%'}}/>}</div>};

// Generic horizontal gauge. zones: [[label,from,to,color]]; thr: dashed threshold marker.
export function Gauge({value,zones,thr,aria}){
  return <div className="gauge" role="img" aria-label={aria}>
    <div className="gbar">{zones.map(([n,a,b,c])=><i key={n} style={{width:b-a+'%',background:c}}/>)}
      {thr!=null&&<div className="gthr" style={{left:thr+'%'}}/>}{value!=null&&<div className="gmark" style={{left:Math.min(100,Math.max(0,value))+'%'}}/>}</div>
    <div className="glab">{zones.map(([n,a,b])=><span key={n} style={{width:b-a+'%'}} title={n}>{b-a>=14?n:''}</span>)}</div></div>}
export const MoistureGauge=({value,dry,crit=15})=>{const a=Math.min(crit,dry-5);
  return <Gauge value={value} thr={dry} aria={`Soil moisture ${value}%, irrigation starts below ${dry}%`}
    zones={[['Critical',0,a,'var(--danger)'],['Low',a,dry,'var(--warning)'],['Optimal',dry,Math.min(100,dry+30),'var(--success)'],['Wet',Math.min(100,dry+30),100,'#5B7F95']]}/>};

const Tip=({active,payload,label,M})=>active&&payload?.length?<div className="tip"><small>{label}</small><b>{payload[0].value}{M.unit}</b></div>:null;
const tk={fontSize:11,fill:'#6B706C'};
export function SensorChart({metric,range,height=260,refVal}){
  const M=METRICS[metric],[d,setD]=useState(null);
  // Show a skeleton when metric/range changes, but refresh silently (no flicker) every minute / on demand.
  useEffect(()=>{let ok=true;setD(null);const load=()=>sensorService.history(metric,range).then(x=>ok&&setD(x)).catch(()=>{});
    load();const t=setInterval(load,60000);window.addEventListener('terra:refresh',load);
    return()=>{ok=false;clearInterval(t);window.removeEventListener('terra:refresh',load)}},[metric,range]);
  if(!d) return <div className="skel" style={{height}} aria-label="Loading chart"/>;
  if(!d.length) return <EmptyState title="No readings yet" text="Data will appear once the device starts reporting."/>;
  const rows=d.map(p=>({t:axis(p.ts,range),full:stamp(p.ts),v:p.v})),last=rows[rows.length-1];
  return <div style={{height}}><ResponsiveContainer><AreaChart data={rows} margin={{top:8,right:12,left:-12,bottom:0}}>
    <defs><linearGradient id={'g'+metric} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1F4D3A" stopOpacity=".16"/><stop offset="1" stopColor="#1F4D3A" stopOpacity="0"/></linearGradient></defs>
    <CartesianGrid vertical={false} stroke="#E4E1D8"/>
    <XAxis dataKey="t" tickLine={false} axisLine={false} tick={tk} minTickGap={40}/>
    <YAxis domain={M.domain} tickLine={false} axisLine={false} tick={tk} unit={M.unit} width={48}/>
    <Tooltip content={<Tip M={M}/>} labelFormatter={(_,p)=>p?.[0]?.payload.full} cursor={{stroke:'#1F4D3A',strokeOpacity:.25}}/>
    {refVal!=null&&<ReferenceLine y={refVal} stroke="#B7791F" strokeDasharray="4 4" label={{value:'Irrigation starts '+refVal+M.unit,fontSize:11,fill:'#B7791F',position:'insideBottomRight'}}/>}
    <Area type="monotone" dataKey="v" stroke="#1F4D3A" strokeWidth={2} fill={'url(#g'+metric+')'} animationDuration={500}/>
    <ReferenceDot x={last.t} y={last.v} r={4} fill="#1F4D3A" stroke="#fff" strokeWidth={2}/>
  </AreaChart></ResponsiveContainer></div>}

export function EnvChart({title='Environmental Conditions',thresholds}){
  const [m,setM]=useState('moisture'),[r,setR]=useState('24H');
  const refs={moisture:thresholds?.soil_start};
  return <Panel title={title} right={<div className="ctl"><Seg label="Metric" opts={Object.entries(METRICS).map(([k,v])=>[k,v.label])} value={m} onChange={setM}/><Seg label="Time range" opts={['6H','24H','7D','30D']} value={r} onChange={setR}/></div>}><SensorChart metric={m} range={r} refVal={refs[m]}/></Panel>}

export function ConfidenceMeter({value}){const n=Math.round(value/5);
  return <div className="conf" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label="Model confidence"><b>{value}%</b>
    <div>{Array.from({length:20},(_,i)=><i key={i} className={i<n?'on':''} style={{'--d':i*30+'ms'}}/>)}</div></div>}

const AT={critical:'bad',warning:'warn',resolved:'ok',info:'neutral'};
export const AlertList=({items})=>items?items.length?<ul className="alist">{items.map(a=><li key={a.id} style={a.read?undefined:{fontWeight:500}}><StatusBadge tone={AT[a.level]||'neutral'}>{a.level[0].toUpperCase()+a.level.slice(1)}</StatusBadge><span>{a.text}</span><small>{stamp(a.ts)}</small></li>)}</ul>
  :<EmptyState title="Everything looks good" text="No alerts need your attention."/>:<Skel h={120}/>;
