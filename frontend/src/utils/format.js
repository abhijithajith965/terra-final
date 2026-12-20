export const ago=iso=>{if(!iso)return 'never';const s=Math.max(0,(Date.now()-new Date(iso))/1000);
  if(s<60)return Math.round(s)+' seconds ago';if(s<3600)return Math.round(s/60)+' min ago';
  if(s<86400)return Math.round(s/3600)+' h ago';return Math.round(s/86400)+' d ago'};
export const stamp=iso=>{if(!iso)return '—';const d=new Date(iso),n=new Date(),
  t=d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
  return d.toDateString()===n.toDateString()?'Today, '+t:d.toLocaleDateString('en-IN',{month:'short',day:'numeric'})+', '+t};
export const axis=(iso,range)=>{const d=new Date(iso);
  return range==='7D'||range==='30D'?d.toLocaleDateString('en-IN',{month:'short',day:'numeric'}):d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})};
export const initials=n=>(n||'?').trim().split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
export const greeting=()=>{const h=new Date().getHours();return h<12?'Good morning':h<17?'Good afternoon':'Good evening'};
export const num=(v,d=0)=>v==null?'—':(+v).toFixed(d);
