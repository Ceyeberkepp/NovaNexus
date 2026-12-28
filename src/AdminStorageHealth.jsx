import React,{useEffect,useState,useRef} from 'react';
import {HardDrive,RefreshCw} from 'lucide-react';
function formatBytes(value){
 if(typeof value!=='string'||!/^\d+$/.test(value))return 'Not configured';
 const bytes=BigInt(value);const units=['B','KiB','MiB','GiB','TiB','PiB','EiB'];let scale=1n,index=0;
 while(index<units.length-1&&bytes>=scale*1024n){scale*=1024n;index++}
 const tenths=bytes*10n/scale;
 return index===0?bytes+' B':(tenths/10n)+'.'+(tenths%10n)+' '+units[index];
}
export default function AdminStorageHealth(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const active=useRef(null);
 async function refresh(){
  active.current?.abort();const controller=new AbortController();active.current=controller;
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/admin/storage/health',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
   const body=await r.json().catch(()=>({}));if(!r.ok)throw Error(body.error||'Storage health unavailable');
   if(typeof body.enabled!=='boolean'||!['completedCount','pendingCount','expiredCount'].every(k=>Number.isSafeInteger(body[k])&&body[k]>=0))throw Error('Invalid storage health response');
   if(!controller.signal.aborted)setData(body);
  }catch(e){if(!controller.signal.aborted){setData(null);setError(e.message);}}
  finally{if(active.current===controller){active.current=null;setBusy(false);}}
 }
 useEffect(()=>{void refresh();return()=>{active.current?.abort();active.current=null;};},[]);
 return <section className="max-w-5xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm" aria-label="Transfer storage health">
  <header className="flex flex-wrap justify-between items-center gap-3"><div className="flex gap-3 items-center"><span className="grid place-items-center rounded-xl bg-indigo-50 text-indigo-700 w-12 h-12"><HardDrive size={23}/></span><div><h2 className="text-xl font-semibold text-slate-900">Transfer storage</h2><p className="text-sm text-slate-500">Live resumable attachment reservations and configured quota.</p></div></div><button type="button" disabled={busy} onClick={refresh} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-indigo-700 disabled:opacity-50"><RefreshCw size={16}/> Refresh</button></header>
  {busy&&<p role="status" className="text-sm text-slate-500">Refreshing storage data…</p>}
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {data&&<><p className={'rounded-lg p-3 text-sm font-semibold '+(data.enabled?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800')}>{data.enabled?'Resumable transfers enabled':'Resumable transfers disabled or quota not configured'}</p>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[['Configured quota',formatBytes(data.quotaBytes)],['Available after expired cleanup',formatBytes(data.availableAfterCleanupBytes)],['Completed files',data.completedCount+' · '+formatBytes(data.completedBytes)],['Pending transfers',data.pendingCount+' · '+formatBytes(data.pendingBytes)],['Expired reservations',data.expiredCount+' · '+formatBytes(data.expiredBytes)]].map(([label,value])=><div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 font-semibold text-slate-900 break-words">{value}</p></div>)}</div>
   <p className="text-xs text-slate-500">These are logical resumable-transfer reservations, not physical disk capacity, recording usage or LightNAS connectivity. Expired reservations are cleaned when new uploads are reserved.</p></>}
 </section>;
}
