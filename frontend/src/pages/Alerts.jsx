import {Panel,AlertList} from '../components/ui';
import {useAsync} from '../state/useAsync';
import {alertService} from '../services';
export default function Alerts({live}){
  const a=useAsync(alertService.list,[live.unread]);
  return <Panel title="Alert history" right={live.unread>0&&<button className="btn" onClick={()=>alertService.markRead().then(live.refresh)}>Mark all as read</button>}><AlertList items={a}/></Panel>}
