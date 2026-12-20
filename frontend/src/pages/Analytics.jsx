import {useState} from 'react';
import {BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer} from 'recharts';
import {Panel,SensorChart,Seg,Skel} from '../components/ui';
import {useAsync} from '../state/useAsync';
import {analyticsService} from '../services';
import {num} from '../utils/format';
export default function Analytics({live}){
  const [r,setR]=useState('7D'),a=useAsync(()=>analyticsService.summary(r),[r]),t=live.thresholds,mins=a?Math.round(a.water_s/60*10)/10:0;
  return <div className="stack"><div className="hello"><h2>Environmental overview</h2><Seg label="Date range" opts={['24H','7D','30D']} value={r} onChange={setR}/></div>
  <section className="kpis4">{a?[['Avg soil moisture',num(a.moisture,1)+'%'],['Avg temperature',num(a.temperature,1)+'°C'],['Avg humidity',num(a.humidity)+'%'],['Irrigation runs',a.cycles+' · '+mins+' min']].map(([k,v])=><Panel key={k}><div className="lab">{k}</div><div className="big sm">{v}</div></Panel>):[0,1,2,3].map(i=><Skel key={i} h={80}/>)}</section>
  <section className="row2 eq">{[['moisture','Soil moisture',t?.soil_start],['temperature','Temperature'],['humidity','Humidity']].map(([m,n,ref])=><Panel key={m} title={n+' trend'}><SensorChart metric={m} range={r} height={200} refVal={ref}/></Panel>)}
    <Panel title="Irrigation runs">{a?<div style={{height:200}}><ResponsiveContainer><BarChart data={a.daily} margin={{top:8,right:8,left:-20,bottom:0}}><CartesianGrid vertical={false} stroke="#E4E1D8"/><XAxis dataKey="k" tickLine={false} axisLine={false} tick={{fontSize:11,fill:'#6B706C'}} minTickGap={16}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{fontSize:11,fill:'#6B706C'}}/><Tooltip cursor={{fill:'#F1EFE8'}} formatter={v=>[v,'Runs']}/><Bar dataKey="c" fill="#1F4D3A" radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div>:<Skel h={200}/>}</Panel></section></div>}
