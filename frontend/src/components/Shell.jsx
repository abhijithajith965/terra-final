import {LayoutDashboard,Activity,Droplets,Leaf,MessageCircle,BarChart3,Cpu,Bell,Settings,Sprout} from 'lucide-react';
import {initials} from '../utils/format';
import {USE_MOCK,mockControl} from '../services';
export const NAV=[['overview','Overview',LayoutDashboard,'Real-time conditions across your growing environment'],['monitoring','Monitoring',Activity,'Live sensor readings and history'],['irrigation','Irrigation',Droplets,'Pump mode, manual control and run history'],['plant','Plant Health',Leaf,'Analyze a leaf image for potential disease'],['assistant','Assistant',MessageCircle,'Ask farming questions in English or Malayalam'],['analytics','Analytics',BarChart3,'Long-term environmental trends'],['devices','Devices',Cpu,'IoT hardware and connectivity'],['alerts','Alerts',Bell,'Events that need your attention'],['settings','Settings',Settings,'Irrigation rules, calibration and notifications']];
const Item=({n,page,go})=>{const I=n[2];return <button aria-current={page===n[0]?'page':undefined} onClick={()=>go(n[0])} title={n[1]}><I size={17}/><span className="lbl">{n[1]}</span></button>};

export const Sidebar=({page,go,live})=>{const name=live.profile?.name||'Farmer';
  return <aside className="side"><div className="brand"><div className="mark"><Sprout size={16}/></div><div className="lbl"><b>Terra</b><small>Crop Intelligence</small></div></div>
  <nav className="nav" aria-label="Primary">{NAV.slice(0,6).map(n=><Item key={n[0]} n={n} page={page} go={go}/>)}<h4 className="lbl">System</h4>{NAV.slice(6).map(n=><Item key={n[0]} n={n} page={page} go={go}/>)}</nav>
  <div className="me"><div className="av">{initials(name)}</div><div className="lbl"><b>{name}</b><small>Farm owner</small></div></div></aside>};

export const Header=({page,live,go})=>{const n=NAV.find(x=>x[0]===page),off=!live.online&&!live.loading;
  return <header className="top"><div><h1>{n[1]}</h1><p>{n[3]}</p></div>
  <div className="tr"><span className={'online'+(off?' off':'')}><i/>{live.loading?'Connecting…':off?'Device offline':'Device online'}</span>
  <button className="icb" aria-label={`Alerts${live.unread?`, ${live.unread} unread`:''}`} onClick={()=>go('alerts')}><Bell size={17}/>{live.unread>0&&<em/>}</button><div className="av">{initials(live.profile?.name)}</div></div></header>};

export const MobileNav=({page,go})=><nav className="mnav" aria-label="Mobile">{[0,2,3,4,7].map(i=>{const n=NAV[i],I=n[2];return <button key={n[0]} aria-current={page===n[0]?'page':undefined} onClick={()=>go(n[0])}><I size={20}/><span>{n[1]}</span></button>})}</nav>;

// Only rendered in demo mode (no backend). Lets you preview every state without hardware.
export const DemoBar=({live})=>!USE_MOCK?null:<div className="demo" role="group" aria-label="Demo scenario"><small>Demo</small>{[['healthy','Normal'],['warning','Low'],['critical','Critical'],['irrigating','Irrigating'],['offline','Offline']].map(([k,l])=><button key={k} aria-pressed={mockControl.get()===k} onClick={()=>{mockControl.set(k);live.refresh();window.dispatchEvent(new Event('terra:refresh'))}}>{l}</button>)}</div>;
