import {useCallback,useEffect,useState} from 'react';
// Simple: returns data or null while loading (errors leave it null; use useRemote when you need an error state).
export function useAsync(fn,deps=[]){const [d,setD]=useState(null);
  useEffect(()=>{let ok=true;setD(null);fn().then(x=>ok&&setD(x)).catch(()=>{});return()=>{ok=false}},deps);return d}
export function useRemote(fn,deps=[]){const [s,setS]=useState({data:null,error:null}),[n,setN]=useState(0);
  useEffect(()=>{let ok=true;setS({data:null,error:null});fn().then(data=>ok&&setS({data,error:null})).catch(e=>ok&&setS({data:null,error:e.message}));return()=>{ok=false}},[...deps,n]);
  return {...s,retry:useCallback(()=>setN(x=>x+1),[])}}
