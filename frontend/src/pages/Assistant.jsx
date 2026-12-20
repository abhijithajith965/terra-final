import {useEffect,useRef,useState} from 'react';
import {Send,Mic,Square} from 'lucide-react';
import {Panel,Seg} from '../components/ui';
import {chatService} from '../services';
import {useLang,LANGS} from '../state/useLang';

const T={en:{ph:'Ask a farming question…',send:'Send',think:'Thinking…',ctx:'Use my live farm readings',hi:'Ask me about crops, watering, pests or your sensor readings.',foot:'AI guidance. For serious crop loss, consult your local Krishi Bhavan.',err:'Sorry, I couldn’t answer. Please try again.',
    ex:['Why are my tomato leaves turning yellow?','How often should I water tomatoes?','What does my soil moisture reading mean?']},
  ml:{ph:'കൃഷിയെക്കുറിച്ച് ഒരു ചോദ്യം ചോദിക്കൂ…',send:'അയയ്ക്കുക',think:'ആലോചിക്കുന്നു…',ctx:'എന്റെ തത്സമയ റീഡിംഗുകൾ ഉപയോഗിക്കുക',hi:'വിളകൾ, നനവ്, കീടങ്ങൾ, സെൻസർ റീഡിംഗുകൾ എന്നിവയെക്കുറിച്ച് ചോദിക്കാം.',foot:'AI നൽകുന്ന മാർഗനിർദേശം. വിളനാശം ഗുരുതരമാണെങ്കിൽ അടുത്തുള്ള കൃഷിഭവനുമായി ബന്ധപ്പെടുക.',err:'ക്ഷമിക്കണം, ഉത്തരം നൽകാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.',
    ex:['എന്റെ തക്കാളി ഇലകൾ മഞ്ഞളിക്കുന്നത് എന്തുകൊണ്ടാണ്?','തക്കാളിക്ക് എത്ര തവണ വെള്ളം നൽകണം?','എന്റെ മണ്ണിലെ ഈർപ്പം റീഡിംഗ് എന്താണ് അർത്ഥമാക്കുന്നത്?']}};
const SR=typeof window!=='undefined'&&(window.SpeechRecognition||window.webkitSpeechRecognition);
const load=()=>{try{return JSON.parse(localStorage.getItem('terra.chat'))||[]}catch{return[]}};

export default function Assistant(){
  const [lang,setLang]=useLang(),t=T[lang],[msgs,setMsgs]=useState(load),[text,setText]=useState(''),[busy,setBusy]=useState(false),[ctx,setCtx]=useState(true),[err,setErr]=useState(),[rec,setRec]=useState(false);
  const end=useRef(),sr=useRef();
  useEffect(()=>{end.current?.scrollIntoView({behavior:'smooth',block:'end'});try{localStorage.setItem('terra.chat',JSON.stringify(msgs.slice(-40)))}catch{}},[msgs,busy]);
  const ask=async q=>{q=q.trim();if(!q||busy)return;const next=[...msgs,{role:'user',text:q}];setMsgs(next);setText('');setErr();setBusy(true);
    try{const r=await chatService.send(next.slice(-10),lang,ctx);setMsgs([...next,{role:'assistant',text:r.reply}])}catch(e){setErr(e.message||t.err)}setBusy(false)};
  const mic=()=>{if(rec){sr.current?.stop();return}const r=new SR();r.lang=lang==='ml'?'ml-IN':'en-IN';r.interimResults=false;
    r.onresult=e=>setText(x=>(x+' '+e.results[0][0].transcript).trim());r.onend=()=>setRec(false);r.onerror=()=>setRec(false);sr.current=r;setRec(true);r.start()};
  return <Panel title="Farming assistant" className="chatp" right={<div className="ctl"><label className="chk"><input type="checkbox" checked={ctx} onChange={e=>setCtx(e.target.checked)}/>{t.ctx}</label><Seg label="Language" opts={LANGS} value={lang} onChange={setLang}/></div>}>
    <div className="chat" lang={lang} aria-live="polite">
      {!msgs.length&&<div className="chint"><p>{t.hi}</p><div className="sugg">{t.ex.map(x=><button key={x} className="btn" onClick={()=>ask(x)}>{x}</button>)}</div></div>}
      {msgs.map((m,i)=><div key={i} className={'msg '+m.role}>{m.text}</div>)}
      {busy&&<div className="msg assistant mut">{t.think}</div>}{err&&<div className="msg err" role="alert">{err}</div>}<div ref={end}/></div>
    <form className="cin" onSubmit={e=>{e.preventDefault();ask(text)}}>
      <input className="inp" lang={lang} value={text} onChange={e=>setText(e.target.value)} placeholder={t.ph} aria-label={t.ph} maxLength={500}/>
      {SR&&<button type="button" className="btn" onClick={mic} aria-label={rec?'Stop recording':'Speak'}>{rec?<Square size={16}/>:<Mic size={16}/>}</button>}
      <button className="btn pri" disabled={!text.trim()||busy}><Send size={15}/> {t.send}</button></form>
    <small className="mut">{t.foot} {msgs.length>0&&<button className="lnk" onClick={()=>setMsgs([])}>Clear chat</button>}</small></Panel>}
