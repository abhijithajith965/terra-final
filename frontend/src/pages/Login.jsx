import {useState} from 'react';
import {Sprout} from 'lucide-react';
import {authService} from '../services';
export default function Login({onDone}){
  const [pw,setPw]=useState(''),[err,setErr]=useState(),[busy,setBusy]=useState(false);
  const go=async e=>{e.preventDefault();setBusy(true);setErr();try{await authService.login(pw);onDone()}catch(x){setErr(x.message)}setBusy(false)};
  return <div className="login"><form className="panel pb" onSubmit={go}><div className="mark"><Sprout size={16}/></div><h2>Sign in to Terra</h2><p>Enter the farm password.</p>
    <input className="inp" type="password" autoFocus autoComplete="current-password" aria-label="Password" value={pw} onChange={e=>setPw(e.target.value)}/>
    {err&&<p className="err" role="alert">{err}</p>}<button className="btn pri" disabled={!pw||busy}>{busy?'Signing in…':'Sign in'}</button></form></div>}
