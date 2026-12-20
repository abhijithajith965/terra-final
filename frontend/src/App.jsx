import {useEffect,useState} from 'react';
import {Sidebar,Header,MobileNav,DemoBar} from './components/Shell';
import {useLive} from './state/useLive';
import {authService,USE_MOCK} from './services';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Monitoring from './pages/Monitoring';
import Irrigation from './pages/Irrigation';
import PlantHealth from './pages/PlantHealth';
import Assistant from './pages/Assistant';
import Analytics from './pages/Analytics';
import Devices from './pages/Devices';
import Alerts from './pages/Alerts';
import Settings from './pages/Settings';
const PAGES={overview:Dashboard,monitoring:Monitoring,irrigation:Irrigation,plant:PlantHealth,assistant:Assistant,analytics:Analytics,devices:Devices,alerts:Alerts,settings:Settings};
function Main({onOut}){
  const [page,setPage]=useState('overview'),live=useLive(),P=PAGES[page];
  return <div className="app"><Sidebar page={page} go={setPage} live={live}/><div className="main"><Header page={page} live={live} go={setPage}/><main key={page} className="page"><P live={live} go={setPage}/></main></div><MobileNav page={page} go={setPage}/><DemoBar live={live}/></div>}
export default function App(){
  const [ok,setOk]=useState(()=>USE_MOCK||authService.has());
  useEffect(()=>{const f=()=>setOk(false);window.addEventListener('terra:logout',f);return()=>window.removeEventListener('terra:logout',f)},[]);
  return ok?<Main/>:<Login onDone={()=>setOk(true)}/>}
