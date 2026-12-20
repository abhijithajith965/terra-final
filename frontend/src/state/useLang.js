import {useState} from 'react';
export const LANGS=[['en','English'],['ml','മലയാളം']];
export function useLang(){const [l,set]=useState(()=>{try{return localStorage.getItem('terra.lang')||'en'}catch{return 'en'}});
  return [l,v=>{set(v);try{localStorage.setItem('terra.lang',v)}catch{}}]}
