import React,{useEffect,useRef,useState} from 'react';
import {launchTarget} from './workspace-app-catalog.mjs';

export default function GroupWorkspaceApps({group}){
 const [apps,setApps]=useState([]),[canManage,setCanManage]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const active=useRef(null),operation=useRef(false);
 const url='/api/collaboration/groups/apps?group='+encodeURIComponent(group.id);
 async function refresh(signal){
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!Array.isArray(data.apps)||typeof data.canManage!=='boolean')throw Error(data.error||'Group apps unavailable');
  if(!signal.aborted){setApps(data.apps.filter(a=>launchTarget(a)?.url));setCanManage(data.canManage);setError('');}
 }
 async function load(){
  if(operation.current||active.current)return;
  const controller=new AbortController();active.current=controller;
  try{await refresh(controller.signal);}
  catch(e){if(!controller.signal.aborted){setApps([]);setCanManage(false);setError(e.message);}}
  finally{if(active.current===controller){active.current=null;setBusy(false);}}
 }
 useEffect(()=>{
  void load();
  const timer=setInterval(load,10000);
  window.addEventListener('focus',load);
  return()=>{clearInterval(timer);window.removeEventListener('focus',load);active.current?.abort();active.current=null;operation.current=false;};
 },[url]);
 async function change(app,action){
  if(operation.current||!canManage)return;
  active.current?.abort();const controller=new AbortController();active.current=controller;operation.current=true;setBusy(true);setError('');
  let failure='';
  try{
   const response=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:app.key,action}),signal:controller.signal});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true)failure=data.error||'Unable to save group app';
   if(!controller.signal.aborted)await refresh(controller.signal);
   if(!controller.signal.aborted&&failure)setError(failure);
  }catch(e){if(!controller.signal.aborted){setApps([]);setCanManage(false);setError(e.message);}}
  finally{if(active.current===controller){active.current=null;operation.current=false;setBusy(false);}}
 }
 const attached=apps.filter(a=>a.added),available=apps.filter(a=>!a.added);
 return <section aria-label="Group apps" className="rounded-lg border p-3 space-y-3">
  <div className="flex items-center justify-between"><h3 className="font-semibold">Group apps</h3><button type="button" disabled={busy} onClick={load} className="text-indigo-700 text-sm">Refresh</button></div>
  <p className="text-xs text-slate-500">Approved links open in a new tab. No group messages or credentials are shared with the app.</p>
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  {busy&&<p role="status" className="text-sm text-slate-500">Loading group apps…</p>}
  {!busy&&!attached.length&&!error&&<p className="text-sm text-slate-500">No apps attached to this group.</p>}
  {attached.map(app=><div key={app.key} className="flex flex-wrap items-center gap-2 rounded border p-2"><div className="min-w-0 flex-1"><a href={launchTarget(app).url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="font-semibold text-sm text-indigo-700 break-words">{app.name}</a><p className="text-xs text-slate-500 break-words">{app.publisher}</p></div>{canManage&&<button type="button" disabled={busy} onClick={()=>change(app,'remove')} className="text-sm text-rose-700">Remove</button>}</div>)}
  {canManage&&<div className="border-t pt-3 space-y-2"><h4 className="text-sm font-semibold">Attach an approved app</h4>{!available.length&&!busy&&<p className="text-xs text-slate-500">No additional approved organization apps.</p>}{available.map(app=><div key={app.key} className="flex justify-between items-center gap-2"><span className="text-sm break-words">{app.name}</span><button type="button" disabled={busy} onClick={()=>change(app,'add')} className="rounded border px-2 py-1 text-indigo-700 text-sm">Add</button></div>)}</div>}
 </section>;
}
