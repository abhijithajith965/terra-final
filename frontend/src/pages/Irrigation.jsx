import {Panel,Skel,EmptyState} from '../components/ui';
import {AlertBanner,PumpPanel} from '../components/Irrigation';
import {useAsync} from '../state/useAsync';
import {irrigationService} from '../services';
import {stamp} from '../utils/format';
export default function Irrigation({live}){
  const h=useAsync(irrigationService.history,[live.pump?.last_run?.id]);
  if(live.loading) return <Skel h={320}/>;
  return <div className="stack"><AlertBanner live={live}/>
    <section className="row2 eq"><PumpPanel live={live}/>
      <Panel title="Recent irrigation">{!h?<Skel h={120}/>:h.length?<ul className="alist">{h.map(x=><li key={x.id}><span><b>{x.reason==='auto'?'Automatic':'Manual'}</b> · {x.seconds>=60?`${Math.floor(x.seconds/60)} min ${x.seconds%60}s`:`${x.seconds} s`}</span><small>{stamp(x.ts)}</small></li>)}</ul>:<EmptyState title="No irrigation yet" text="Pump runs will be listed here."/>}</Panel></section></div>}
