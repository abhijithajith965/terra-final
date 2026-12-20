import {useRef,useState} from 'react';
import {Upload,Check,Loader2,TriangleAlert} from 'lucide-react';
import {Panel,StatusBadge,ConfidenceMeter,EmptyState,ErrorState,Seg,Skel} from '../components/ui';
import {useAsync} from '../state/useAsync';
import {useLang,LANGS} from '../state/useLang';
import {plantHealthService} from '../services';
import {stamp} from '../utils/format';

const STEPS=['Uploading','Analyzing'];
// Phone photos are often 4–8 MB; shrink before upload (matters on rural mobile data).
const shrink=(file,max=1280)=>new Promise(res=>{const img=new Image(),u=URL.createObjectURL(file);
  img.onload=()=>{URL.revokeObjectURL(u);const k=Math.min(1,max/Math.max(img.width,img.height));if(k===1&&file.size<1.5e6)return res(file);
    const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    c.toBlob(b=>res(b?new File([b],file.name.replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'}):file),'image/jpeg',.9)};
  img.onerror=()=>{URL.revokeObjectURL(u);res(file)};img.src=u});

export default function PlantHealth(){
  const [file,setFile]=useState(),[url,setUrl]=useState(),[dim,setDim]=useState(),[step,setStep]=useState(),[res,setRes]=useState(),[err,setErr]=useState(),[drag,setDrag]=useState(false),[fb,setFb]=useState();
  const [q,setQ]=useState(''),[f,setF]=useState('all'),[lang,setLang]=useLang(),ref=useRef(),[tick,setTick]=useState(0),hist=useAsync(plantHealthService.history,[tick]);
  const pick=fl=>{if(!fl)return;if(!/^image\/(png|jpe?g)$/.test(fl.type)||fl.size>15e6)return setErr('Please choose a PNG or JPG under 15MB.');setErr();setRes();setFb();setFile(fl);setUrl(URL.createObjectURL(fl))};
  const clear=()=>{setFile();setUrl();setRes();setDim();setStep();setErr();setFb()};
  const run=async()=>{setRes();setErr();setFb();try{const r=await plantHealthService.predict(await shrink(file),lang,setStep);setRes(r);setTick(t=>t+1)}catch(e){setErr(e.message)}setStep()};
  const rows=(hist||[]).filter(r=>(f==='all'||(f==='healthy')===r.healthy)&&(r.plant+r.result).toLowerCase().includes(q.toLowerCase()));
  const si=STEPS.indexOf(step),weak=res&&(res.low_confidence||res.confidence<60);
  const vote=ok=>{setFb(ok?'yes':'no');plantHealthService.feedback(res.id,ok).catch(()=>{})};
  return <div className="stack">
    <section className="ph2"><Panel title="Analyze a leaf" right={<div className="ctl"><small style={{alignSelf:'center'}}>Result language</small><Seg label="Result language" opts={LANGS} value={lang} onChange={setLang}/></div>}>
      {!file?<div className={'drop'+(drag?' over':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);pick(e.dataTransfer.files[0])}}>
        <Upload size={22}/><b>Upload a leaf photo</b><p>One leaf, close-up, in daylight. PNG or JPG.</p>
        <input ref={ref} type="file" accept="image/png,image/jpeg" hidden onChange={e=>pick(e.target.files[0])}/><button className="btn pri" onClick={()=>ref.current.click()}>Choose Image</button>{err&&<p className="err" role="alert">{err}</p>}</div>
      :<div className="prev"><img src={url} alt={'Uploaded plant: '+file.name} onLoad={e=>setDim(`${e.target.naturalWidth} × ${e.target.naturalHeight}px`)}/>
        <div><b>{file.name}</b><p className="mut">{dim||'—'} · {(file.size/1024).toFixed(0)} KB</p>
          {step?<ol className="steps" aria-live="polite">{STEPS.map((s,i)=><li key={s} className={i<si?'done':i===si?'cur':''}>{i<si?<Check size={14}/>:i===si?<Loader2 size={14} className="spin"/>:<i/>}{s}{i===si?'…':''}</li>)}</ol>
          :<><div className="bact"><button className="btn" onClick={clear}>Remove</button><button className="btn pri" onClick={run}>{res||err?'Analyze again':'Analyze Plant'}</button></div>{err&&<p className="err" role="alert" style={{marginTop:10}}>{err}</p>}</>}</div></div>}
    </Panel>
    {res&&<Panel title="Analysis result" right={<StatusBadge tone={weak?'neutral':res.healthy?'ok':'warn'}>{weak?'Not sure':res.healthy?'Looks healthy':'Potential disease detected'}</StatusBadge>} className="res">
      {weak&&<p className="warnbox"><TriangleAlert size={14}/> The model isn’t confident. Retake the photo: a single leaf, filling the frame, in daylight, in focus.</p>}
      <dl className="kv"><div><dt>Plant</dt><dd>{res.plant}</dd></div><div><dt>Condition</dt><dd>{res.condition}</dd></div></dl>
      <div className="lab">Confidence</div><ConfidenceMeter value={res.confidence}/>
      {res.top?.length>1&&<><h4>Other possibilities</h4><ul className="alist">{res.top.slice(1,3).map(t=><li key={t.label}><span>{t.label}</span><small>{t.conf}%</small></li>)}</ul></>}
      <h4>What this means</h4><p>{res.means}</p>
      {res.treatment?.length>0&&<><h4>Suggested treatment</h4><ul className="bul">{res.treatment.map(x=><li key={x}>{x}</li>)}</ul></>}
      {res.prevention?.length>0&&<><h4>Prevention</h4><ul className="bul">{res.prevention.map(x=><li key={x}>{x}</li>)}</ul></>}
      <p className="disc">AI-generated prediction from a single image — not a confirmed diagnosis. For serious crop loss, consult your local Krishi Bhavan.</p>
      <div className="bact" style={{marginTop:12}}>{fb?<small>Thanks — your feedback helps improve the model.</small>:<><small>Was this correct?</small><div><button className="btn" onClick={()=>vote(true)}>Yes</button><button className="btn" onClick={()=>vote(false)}>No</button></div></>}</div></Panel>}
    </section>
    <Panel title="Recent analyses" right={<div className="ctl"><input className="inp" placeholder="Search" aria-label="Search analyses" value={q} onChange={e=>setQ(e.target.value)}/><select className="inp" aria-label="Filter" value={f} onChange={e=>setF(e.target.value)}><option value="all">All</option><option value="healthy">Healthy</option><option value="disease">Disease</option></select></div>}>
      {!hist?<Skel h={110}/>:rows.length?<div className="tw"><table><thead><tr><th>Date</th><th>Plant</th><th>Result</th><th className="r">Confidence</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{stamp(r.ts)}</td><td>{r.plant}</td><td><StatusBadge tone={r.healthy?'ok':'warn'}>{r.result}</StatusBadge></td><td className="r">{r.conf}%</td></tr>)}</tbody></table></div>
      :<EmptyState title="No plant analyses yet" text="Upload a leaf photo above to get started." action="Upload a photo" onAction={()=>window.scrollTo({top:0,behavior:'smooth'})}/>}
    </Panel></div>}
