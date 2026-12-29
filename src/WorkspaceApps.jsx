import React,{useCallback,useEffect,useRef,useState} from 'react';
import {LayoutGrid as AppsIcon,Link as LinkIcon} from 'lucide-react';
import {availableApps,filterApps,launchTarget,pinnedApps,suiteTemplateForm,unconfiguredSuiteTemplates} from './workspace-app-catalog.mjs';

async function request(path,options={}){
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||'Workspace apps unavailable');
 return data;
}
export function useWorkspaceApps(user){
 const id=user?.isGuest?null:user?.id;
 const [state,setState]=useState({id:null,apps:[],loading:true,error:''});
 const controller=useRef(null),activeId=useRef(id);activeId.current=id;
 const refresh=useCallback(async()=>{
  if(!id||activeId.current!==id)return false;
  controller.current?.abort();
  const current=new AbortController();controller.current=current;
  try{
   const data=await request('/api/workspace/apps',{signal:current.signal});
   if(!Array.isArray(data.apps))throw Error('Invalid app catalog');
   if(current.signal.aborted)return false;
   setState({id,apps:data.apps,loading:false,error:''});return true;
  }catch(e){
   if(!current.signal.aborted)setState({id,apps:[],loading:false,error:e.message});
   return false;
  }
 },[id]);
 useEffect(()=>{
  if(!id)return;
  void refresh();
  const timer=setInterval(refresh,20000);
  const focus=()=>void refresh();
  window.addEventListener('focus',focus);
  return()=>{clearInterval(timer);window.removeEventListener('focus',focus);controller.current?.abort();};
 },[id,refresh]);
 return {...(state.id===id?state:{apps:[],loading:!!id,error:''}),refresh};
}
function Launch({app,onNavigate,children,className}){
 const target=launchTarget(app);
 if(!target)return null;
 if(target.url)return <a className={className} href={target.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={app.name+' (opens in a new tab)'} title={app.name}>{children}</a>;
 return <button type="button" className={className} onClick={()=>onNavigate(target.tab)} aria-label={app.name} title={app.name}>{children}</button>;
}
export function WorkspaceAppPins({apps,onNavigate,collapsed=false}){
 const pins=pinnedApps(apps);
 if(!pins.length)return null;
 return <div className="border-t border-slate-100 mt-2 pt-2 space-y-1">
  {!collapsed&&<h3 className="px-3 text-xs font-semibold text-slate-500">Pinned apps</h3>}
  {pins.map(app=><Launch key={app.key} app={app} onNavigate={onNavigate} className={'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-indigo-50 '+(collapsed?'justify-center':'')}><span className="shrink-0">{app.kind==='external'?<LinkIcon/>:<AppsIcon/>}</span>{!collapsed&&<span className="truncate">{app.name}</span>}</Launch>)}
 </div>;
}
export default function WorkspaceApps({user,catalog,onNavigate}){
 return <AppsPanel key={String(user?.id)} user={user} catalog={catalog} onNavigate={onNavigate}/>;
}
function AppsPanel({user,catalog,onNavigate}){
 const [query,setQuery]=useState(''),[category,setCategory]=useState('all'),[section,setSection]=useState('all'),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState('');
 const [form,setForm]=useState({name:'',description:'',publisher:'',url:''});
 const [editing,setEditing]=useState(null);
 const [template,setTemplate]=useState('');
 const lock=useRef(false),lifecycle=useRef(null);
 useEffect(()=>{const controller=new AbortController();lifecycle.current=controller;return()=>controller.abort();},[]);
 async function mutate(path,method,body){
  const current=lifecycle.current;
  if(lock.current||!current||current.signal.aborted)return false;
  lock.current=true;setBusy(true);setNotice('');setFailure('');
  let saved=false;
  try{
   await request(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:current.signal});
   saved=true;
   if(current.signal.aborted)return true;
   const refreshed=await catalog.refresh();
   if(!current.signal.aborted){if(refreshed)setNotice('Changes saved.');else setFailure('Changes saved, but the catalog could not be refreshed.');}
   return true;
  }catch(e){if(!current.signal.aborted)setFailure(e.message);return saved;}
  finally{lock.current=false;if(!current.signal.aborted)setBusy(false);}
 }
 const apps=availableApps(catalog.apps);
 const categories=[...new Set(apps.map(a=>a.category))].sort();
 useEffect(()=>{if(category!=='all'&&!categories.includes(category))setCategory('all');},[category,categories.join('|')]);
 const visible=filterApps(apps,{query,category,added:section==='added'});
 const admin=user?.role==='Admin';
 const suiteOptions=unconfiguredSuiteTemplates(catalog.apps);
 function selectSuite(id){setTemplate(id);const details=suiteTemplateForm(id);if(details)setForm(details);else setForm({name:'',description:'',publisher:'',url:''});}
 function personal(app,action){return mutate('/api/workspace/apps','POST',{key:app.key,action});}
 function organization(app,method,extra={}){return mutate('/api/admin/workspace/apps',method,{id:Number(app.key.split(':')[1]),...extra});}
 function resetForm(){setEditing(null);setTemplate('');setForm({name:'',description:'',publisher:'',url:''});}
 function edit(app){setEditing(app.key);setTemplate('');setForm({name:app.name,description:app.description,publisher:app.publisher,url:app.url});setFailure('');setNotice('');}
 async function create(e){e.preventDefault();const body=editing?{...form,id:Number(editing.split(':')[1])}:form;if(await mutate('/api/admin/workspace/apps',editing?'PUT':'POST',body)&&!lifecycle.current?.signal.aborted)resetForm();}
 const button='rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50';
 return <section className="mx-auto max-w-6xl p-4 space-y-5 md:p-8">
  <header className="flex flex-wrap justify-between items-center gap-3"><div><h1 className="text-2xl font-bold">Workspace Apps</h1><p className="text-sm text-slate-500">Browse Cyverax suite apps and approved organization integrations.</p></div><button className={button} disabled={busy} onClick={()=>catalog.refresh()}>Refresh</button></header>
  <nav aria-label="App sections" className="flex flex-wrap gap-2">{[['all','Available apps'],['added','Added by me'],...(admin?[['manage','Manage organization links']]:[])].map(([key,label])=><button type="button" aria-pressed={section===key} key={key} className={'rounded-lg px-3 py-2 text-sm font-semibold '+(section===key?'bg-indigo-100 text-indigo-700':'text-slate-600')} onClick={()=>setSection(key)}>{label}</button>)}</nav>
  {catalog.error&&<p role="alert" className="bg-rose-50 text-rose-700 rounded-lg p-3 text-sm">{catalog.error}</p>}
  {failure&&<p role="alert" className="bg-rose-50 text-rose-700 rounded-lg p-3 text-sm">{failure}</p>}
  {notice&&<p role="status" className="bg-emerald-50 text-emerald-800 rounded-lg p-3 text-sm">{notice}</p>}
  {catalog.loading?<p role="status" className="text-sm text-slate-500">Loading apps…</p>:section==='manage'&&admin?
   <div className="grid lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)] gap-4">
    <form onSubmit={create} className="border rounded-xl p-4 space-y-3 h-fit">
     <h2 className="font-semibold">{editing?'Edit organization link':'New organization link'}</h2>{editing&&<p role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Saving removes existing personal and group shortcuts and revokes approval. Review and approve the updated link before members can add it again.</p>}<p className="text-xs text-slate-500">Links open in a new tab. No connector credentials or tokens should be included in the URL. New and edited links require a separate approval action.</p>
     {!editing&&<label className="block text-sm font-medium">Cyverax suite app<select value={template} disabled={busy} onChange={e=>selectSuite(e.target.value)} className="block w-full border rounded-lg px-3 py-2 mt-1 text-base"><option value="">Custom organization app</option>{suiteOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="block mt-1 text-xs text-slate-500">Select a product, enter its actual HTTPS service URL, then create and approve the link.</span></label>}
     {[['name','App name',100],['publisher','Publisher',100],['description','Description',500],['url','HTTPS URL',2048]].map(([key,label,max])=><label key={key} className="block text-sm font-medium">{label}<input required type={key==='url'?'url':'text'} maxLength={max} value={form[key]} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))} className="block w-full border rounded-lg px-3 py-2 mt-1 text-base" /></label>)}
     <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm disabled:opacity-50">{editing?'Save and revoke approval':'Create link'}</button>{editing&&<button type="button" disabled={busy} className={button} onClick={resetForm}>Cancel edit</button>}</div>
    </form>
    <div className="space-y-3">
     {!catalog.apps.some(a=>a.kind==='external')&&<p className="text-sm text-slate-500">No organization links configured.</p>}
     {catalog.apps.filter(a=>a.kind==='external').map(app=><article key={app.key} className="border rounded-xl p-4 space-y-2"><h3 className="font-semibold">{app.name}</h3><p className="text-xs text-slate-500">{app.publisher}</p><p className="text-sm text-slate-600 break-words">{app.description}</p><p className="text-xs text-slate-500 break-all">{app.url}</p><p className="text-xs">{app.enabled?'Approved':'Not approved'}</p><div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>edit(app)}>Edit link</button><button className={button} disabled={busy||(!app.enabled&&!app.approvalDigest)} onClick={()=>organization(app,'PATCH',{enabled:!app.enabled,...(!app.enabled?{approvalDigest:app.approvalDigest}:{})})}>{app.enabled?'Revoke approval':'Approve link'}</button><button className={button+' text-rose-600'} disabled={busy} onClick={()=>{if(window.confirm('Remove '+app.name+' and all personal shortcuts?'))organization(app,'DELETE')}}>Remove link</button></div></article>)}
    </div>
   </div>:
   <><div className="flex flex-wrap gap-2"><input aria-label="Search workspace apps" placeholder="Search apps" value={query} onChange={e=>setQuery(e.target.value)} className="flex-1 min-w-[150px] border rounded-lg p-3 text-base"/><select aria-label="App category" value={category} onChange={e=>setCategory(e.target.value)} className="min-w-0 border rounded-lg px-3 py-2 text-sm"><option value="all">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></div>
   {!visible.length&&<div className="rounded-xl border border-dashed border-slate-200 p-6 text-sm text-slate-600">{apps.length===0?<><p className="font-semibold text-slate-800">No approved integrations yet</p><p className="mt-1">{admin?'Add your Cyverax suite products or other organization links.':'Your administrator can add Cyverax suite apps and approved organization links.'}</p>{admin&&<button type="button" onClick={()=>setSection('manage')} className="mt-3 rounded-lg bg-indigo-600 px-3 py-2 text-white font-semibold">Set up suite apps</button>}</>:<p>{section==='added'&&!query&&category==='all'?'You have not added any apps yet.':'No matching apps.'}</p>}</div>}
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visible.map(app=><article key={app.key} className="border rounded-xl p-4 space-y-3">
    <div className="flex gap-3 items-center"><div className="flex items-center justify-center w-10 h-10 shrink-0 rounded-lg bg-indigo-50 text-indigo-700">{app.kind==='external'?<LinkIcon/>:<AppsIcon/>}</div><div className="min-w-0"><h2 className="font-semibold break-words">{app.name}</h2><p className="text-xs text-slate-500">{app.publisher} · {app.category}</p></div></div>
    <p className="text-sm text-slate-600">{app.description}</p>
    {app.kind==='external'&&<p className="text-xs text-slate-500 break-all">Opens external website: {new URL(app.url).hostname}</p>}
    <div className="flex flex-wrap gap-2">
     <Launch app={app} onNavigate={onNavigate} className="rounded-lg bg-indigo-600 text-white px-3 py-2 text-xs font-semibold">Open</Launch>
     {app.added?<><button className={button} disabled={busy} onClick={()=>personal(app,app.pinned?'unpin':'pin')}>{app.pinned?'Unpin':'Pin to navigation'}</button><button className={button} disabled={busy} onClick={()=>personal(app,'remove')}>Remove</button></>:<button className={button} disabled={busy} onClick={()=>personal(app,'add')}>Add</button>}
    </div>
   </article>)}</div></>}
 </section>;
}
