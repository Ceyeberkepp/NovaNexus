import React,{useEffect,useRef,useState} from 'react';
import {ExternalLink,Link2,Plus,RefreshCw,Search,Trash2} from 'lucide-react';
import {groupAppSections,launchTarget} from './workspace-app-catalog.mjs';

export default function GroupWorkspaceApps({group}){
 const [apps,setApps]=useState([]),[canManage,setCanManage]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [query,setQuery]=useState('');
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
  setQuery('');void load();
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
 const {attached,available}=groupAppSections(apps,query);
 const totals=groupAppSections(apps);
 function appCard(app,isAttached){
  return <article key={app.key} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
   <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><Link2 size={20}/></span>
   <div className="min-w-0 flex-1">
    <h5 className="text-sm font-semibold text-slate-800 break-words">{app.name}</h5>
    {app.publisher&&<p className="text-xs text-slate-500 break-words">{app.publisher}</p>}
    {app.description&&<p className="mt-1 text-xs leading-relaxed text-slate-600 break-words">{app.description}</p>}
    <div className="mt-2 flex flex-wrap items-center gap-2">
     {isAttached&&<a href={launchTarget(app).url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700">Open app <ExternalLink size={13}/></a>}
     {canManage&&<button type="button" disabled={busy} onClick={()=>change(app,isAttached?'remove':'add')} aria-label={(isAttached?'Remove ':'Attach ')+app.name} className={'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 '+(isAttached?'text-rose-700':'text-indigo-700')}>{isAttached?<Trash2 size={13}/>:<Plus size={13}/>} {isAttached?'Remove':'Attach'}</button>}
    </div>
   </div>
  </article>;
 }
 return <section aria-label="Group apps" aria-busy={busy} className="rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4 space-y-4">
  <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-800">Group apps</h3><p className="text-xs text-slate-500">Approved links open in a new tab without sharing group messages or credentials.</p></div><button type="button" disabled={busy} onClick={load} className="inline-flex shrink-0 items-center gap-1 rounded-lg border bg-white px-2.5 py-2 text-xs text-indigo-700 disabled:opacity-50"><RefreshCw size={14}/> Refresh</button></div>
  <label className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-slate-500"><Search size={16}/><input aria-label="Search group apps" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search apps or publishers" className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none"/>{query&&<button type="button" onClick={()=>setQuery('')} className="text-xs text-indigo-700">Clear</button>}</label>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">{error}</p>}
  {busy&&<p role="status" className="text-sm text-slate-500">Loading group apps…</p>}
  <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-700">Attached apps</h4><span className="text-xs text-slate-500">{totals.attached.length} attached</span></div>
   {!busy&&!attached.length&&!error&&<p className="rounded-xl border border-dashed p-3 text-sm text-slate-500">{query?'No attached apps match your search.':'No apps attached to this group.'}</p>}
   <div className="grid gap-2 sm:grid-cols-2">{attached.map(app=>appCard(app,true))}</div>
  </div>
  {canManage&&<div className="border-t border-slate-200 pt-3 space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-700">Available approved apps</h4><span className="text-xs text-slate-500">{totals.available.length} available</span></div>{!available.length&&!busy&&<p className="text-xs text-slate-500">{query?'No available apps match your search.':'No additional approved organization apps.'}</p>}<div className="grid gap-2 sm:grid-cols-2">{available.map(app=>appCard(app,false))}</div></div>}
 </section>;
}
