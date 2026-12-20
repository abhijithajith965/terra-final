import {EnvChart,Skel} from '../components/ui';
import {AlertBanner} from '../components/Irrigation';
export default ({live})=>live.loading?<Skel h={300}/>:<div className="stack"><AlertBanner live={live}/><EnvChart title="Live sensor history" thresholds={live.thresholds}/></div>;
