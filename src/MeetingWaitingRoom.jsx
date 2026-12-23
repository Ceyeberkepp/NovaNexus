import {T,LanguageSelect,useLocale} from './LocaleProvider';
import React,{useEffect,useRef,useState} from 'react';
import {Video,ShieldCheck,Users,Clock,ChevronDown,ChevronUp} from 'lucide-react';
import {avatarInitials,profileImage} from './meeting-avatars.mjs';

export function WaitingRoom({roomId,user,rejected,error,onLeave}){
 const {t,locale}=useLocale();
 const [failed,setFailed]=useState(false);
 const image=profileImage(user?.avatar);
 return <main className="nexus-waiting-page">
  <header className="nexus-waiting-header"><span><Video size={20}/></span><strong>NovaNexus</strong><small><T>Meetings</T></small></header>
  <section className="nexus-waiting-card" dir={locale==='ar'?'rtl':'ltr'}>
   <LanguageSelect/>
   <div className="nexus-waiting-avatar">{image&&!failed?<img src={image} alt="" onError={()=>setFailed(true)}/>:avatarInitials(user?.name||'Guest')}</div>
   <div className="nexus-waiting-label"><ShieldCheck size={16}/> {t("Protected meeting")}</div>
   <h1>{t(rejected?'Unable to join meeting':'Waiting for the host')}</h1>
   <p role={rejected?'alert':'status'}>{t(rejected?(error||'Your request was not admitted.'): 'The host will let you in shortly. You will join automatically when your request is approved.')}</p>
   <div className="nexus-waiting-number">{t('Meeting')} {roomId}</div>
   {!rejected&&<><div className="nexus-waiting-dots" aria-hidden="true"><i/><i/><i/></div><p className="nexus-waiting-privacy"><Clock size={15}/> {t("Your camera and microphone are not connected.")}</p>{error&&<p role="status">{t("Checking connection to the waiting room…")}</p>}</>}
   <button type="button" onClick={onLeave}>{t(rejected?'Back to meetings':'Leave waiting room')}</button>
  </section>
 </main>;
}

export function HostWaitingRoom({roomId}){
 const {t,locale}=useLocale();
 const [items,setItems]=useState([]),[open,setOpen]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState({});
 const active=useRef(false),epoch=useRef(0),previous=useRef(new Set());
 const refresh=async()=>{
  const version=++epoch.current;
  try{
   const res=await fetch('/api/meetings/waiting?room='+encodeURIComponent(roomId),{credentials:'same-origin',cache:'no-store'});
   if(!res.ok)throw Error('Waiting room status unavailable');
   const data=await res.json();
   if(!active.current||version!==epoch.current)return;
   const next=data.waiting||[];
   if(next.some(person=>!previous.current.has(person.id)))setOpen(true);
   previous.current=new Set(next.map(person=>person.id));setItems(next);setError('');
  }catch(e){if(active.current&&version===epoch.current)setError(e.message);}
 };
 useEffect(()=>{active.current=true;void refresh();const timer=setInterval(refresh,2500);return()=>{active.current=false;epoch.current++;clearInterval(timer)}},[roomId]);
 async function decide(id,action){
  setBusy(old=>({...old,[id]:true}));setError('');
  try{
   const res=await fetch('/api/meetings/waiting',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:roomId,id,action})});
   const data=await res.json();if(!res.ok)throw Error(data.error||'Unable to update request');
   if(active.current){setItems(old=>old.filter(p=>p.id!==id));void refresh();}
  }catch(e){if(active.current)setError(e.message);}
  finally{if(active.current)setBusy(old=>({...old,[id]:false}));}
 }
 if(!items.length&&!error)return null;
 return <aside className="nexus-host-waiting" aria-label={t("Waiting room management")} dir={locale==='ar'?'rtl':'ltr'}>
  <button className="nexus-host-waiting-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Users size={17}/><span role="status">{t('{count} waiting to join').replace('{count}',new Intl.NumberFormat(locale).format(items.length))}</span>{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>
  {open&&<div className="nexus-host-waiting-panel"><h2>{t("Waiting room")}</h2><p>{t("Only you can admit or deny these requests.")}</p>{error&&<p role="alert">{t(error)}</p>}{items.map(p=><div className="nexus-host-waiting-person" key={p.id}><div className="nexus-host-waiting-person-top"><span>{avatarInitials(p.name)}</span><div><strong>{p.name}</strong><small>{t(p.guest?'Guest':'Workspace member')}</small></div></div><div className="nexus-host-waiting-actions"><button type="button" disabled={busy[p.id]} onClick={()=>decide(p.id,'deny')}>{t("Deny")}</button><button type="button" disabled={busy[p.id]} onClick={()=>decide(p.id,'admit')}>{t("Admit")}</button></div></div>)}</div>}
 </aside>;
}
