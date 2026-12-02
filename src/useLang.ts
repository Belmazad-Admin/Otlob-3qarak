'use client';
// The visitor's language (Arabic by default), remembered in localStorage so a refresh or another page keeps it.
import {useCallback,useEffect,useState} from 'react';
import type {Lang} from './content';
import {LANG_KEY} from './theme';

export function useLang(){
 const [lang,setState]=useState<Lang>('ar');
 // Read after the first render: the server always renders Arabic, so reading earlier would break hydration.
 useEffect(()=>{try{if(localStorage.getItem(LANG_KEY)==='en')setState('en');}catch{}},[]);
 const setLang=useCallback((next:Lang)=>{setState(next);try{localStorage.setItem(LANG_KEY,next);}catch{}},[]);
 return [lang,setLang] as const;
}
