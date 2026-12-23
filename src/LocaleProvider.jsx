import React,{createContext,useContext,useEffect,useState} from 'react';
import {languages,resolveLocale,translate} from './i18n.mjs';
const LocaleContext=createContext({locale:'en',preference:'auto',setPreference:()=>{},t:x=>x});
export function LocaleProvider({children}){
 const [preference,setPreference]=useState(()=>{try{return localStorage.getItem('novanexus.language')||'auto';}catch{return 'auto';}});
 const [regional,setRegional]=useState(()=>navigator.languages?.length?navigator.languages:[navigator.language]);
 const locale=resolveLocale(preference,regional);
 useEffect(()=>{const sync=()=>setRegional(navigator.languages?.length?navigator.languages:[navigator.language]);window.addEventListener('languagechange',sync);return()=>window.removeEventListener('languagechange',sync);},[]);
 useEffect(()=>{document.documentElement.lang=locale;try{localStorage.setItem('novanexus.language',preference);}catch{}},[locale,preference]);
 return <LocaleContext.Provider value={{locale,preference,setPreference,t:key=>translate(locale,key)}}>{children}</LocaleContext.Provider>;
}
export const useLocale=()=>useContext(LocaleContext);
export function LanguageSelect(){const {t,preference,setPreference}=useLocale();return <label className="flex items-center gap-2 text-xs"><span>{t('Language')}</span><select className="rounded border border-slate-300 bg-white text-slate-900 p-1" value={preference} onChange={e=>setPreference(e.target.value)}><option value="auto">{t('Automatic (browser region)')}</option>{Object.entries(languages).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;}
export function T({children}){const {t}=useLocale();return t(children);}
