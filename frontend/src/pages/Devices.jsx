import {Panel,StatusBadge,EmptyState,Skel,ErrorState} from '../components/ui';
import {useRemote} from '../state/useAsync';
import {deviceService} from '../services';
import {ago} from '../utils/format';
export default function Devices(){
  const {data:d,error,retry}=useRemote(deviceService.list);
  if(error) return <ErrorState text={error} onRetry={retry}/>;
  if(!d) return <Skel h={240}/>;
  if(!d.length) return <EmptyState title="No device has reported yet" text="Power on the ESP32 controller. It appears here after its first successful upload."/>;
  return <div className="stack">{d.map(x=><Panel key={x.id} title={x.name} right={<StatusBadge tone={x.online?'ok':'neutral'}>{x.online?'Online':'Offline'}</StatusBadge>}><div className="row2 eq">
    <dl className="kv">{[['Device ID',x.id],['Connection',x.connection],['Last communication',ago(x.last_seen)],['Signal',x.rssi!=null?x.rssi+' dBm':'—'],['Firmware',x.firmware||'—']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <ul className="alist">{x.sensors.map(s=><li key={s.name}><b>{s.name}</b><span className="mut">{s.part} · {s.pin}</span><StatusBadge tone={s.ok?'ok':'bad'}>{s.ok?'OK':'No data'}</StatusBadge></li>)}</ul></div></Panel>)}</div>}
