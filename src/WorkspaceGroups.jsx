import React,{useEffect,useRef,useState} from 'react';
import {Users,RefreshCw} from 'lucide-react';
import {mayManageGroup,groupDirectory} from './workspace-group-directory.mjs';

// Key by account identity so pending results cannot populate another user's view.
export default function WorkspaceGroups(props){
 return <GroupList key={String(props.user?.id ?? '')} {...props}/>;
}
async function loadGroups(signal){
 const response=await fetch('/api/admin/groups',{credentials:'same-origin',cache:'no-store',signal});
 if(!response.ok)throw Error('Groups unavailable');
 const data=await response.json();
 if(!Array.isArray(data.groups))throw Error('Invalid group response');
 return data.groups;
}
function GroupList({user,users=[]}){
 const [groups,setGroups]=useState([]),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(true),[loaded,setLoaded]=useState(false),[selected,setSelected]=useState({});
 const operation=useRef(null);
 function start(){
  if(operation.current)return null;
  const controller=new AbortController();operation.current=controller;setBusy(true);return controller;
 }
 function finish(controller){
  if(operation.current===controller){operation.current=null;setBusy(false);}
 }
 async function refresh(){
  const controller=start();if(!controller)return;
  setError('');setStatus('');
  try{
   const next=await loadGroups(controller.signal);
   if(!controller.signal.aborted){setGroups(next);setLoaded(true);}
  }catch(e){if(!controller.signal.aborted)setError(e.message);}
  finally{finish(controller);}
 }
 useEffect(()=>{
  refresh();
  return()=>{const controller=operation.current;operation.current=null;controller?.abort();};
 },[]);
 async function mutate(group,userID,action){
  const controller=start();if(!controller)return;
  setError('');setStatus('');
  let saved=false;
  try{
   const response=await fetch('/api/admin/groups',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({groupID:group.id,userID,action}),signal:controller.signal});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Group update failed');
   saved=true;
   const next=await loadGroups(controller.signal);
   if(!controller.signal.aborted){setGroups(next);setSelected(previous=>({...previous,[group.id]:''}));setStatus(action==='add_member'?'Member added.':'Member removed.');}
  }catch(e){if(!controller.signal.aborted){
   if(saved){setLoaded(false);setGroups([]);setError('Membership was updated, but the roster could not be refreshed. Refresh before making another change.');}
   else setError(e.message);
  }}finally{finish(controller);}
 }
 return <section className="p-4 md:p-8 space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <h1 className="text-2xl font-bold flex items-center gap-2"><Users size={24}/> My Groups</h1>
   <button type="button" onClick={refresh} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-50"><RefreshCw size={16}/> Refresh</button>
  </div>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {status&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{status}</p>}
  {busy&&!loaded&&<p role="status" className="text-sm text-slate-500">Loading groups…</p>}
  {loaded&&!groups.length&&<p className="text-sm text-slate-500">No groups available.</p>}
  {groups.map(group=>{
   const canManage=mayManageGroup(user,group);
   const {visible,roster,candidates}=groupDirectory(group,users);
   const selectedID=selected[group.id]||'';
   const validSelection=candidates.some(u=>String(u.id)===selectedID);
   return <article key={group.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
    <div><h2 className="font-semibold">{group.name}</h2><p className="text-sm text-slate-500">{group.description}</p></div>
    {group.system_role?<span className="text-xs font-bold text-indigo-600">System role group</span>:canManage?<span className="text-xs font-semibold text-indigo-600">Membership management permitted</span>:null}
    {!visible?<p className="text-sm text-slate-500">The administrator has restricted roster visibility.{canManage?' You may add regular users, but cannot select members to remove here.':''}</p>:<div className="space-y-2"><h3 className="text-sm font-semibold">Members ({roster.length})</h3>{!roster.length?<p className="text-sm text-slate-500">No members.</p>:<ul className="space-y-1">{roster.map(member=><li key={member.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-sm"><span className="min-w-0 break-words">{member.name}</span>{canManage&&member.role==='Regular'&&<button type="button" className="text-rose-700 font-semibold shrink-0" disabled={busy} onClick={()=>mutate(group,Number(member.id),'remove_member')} aria-label={'Remove '+member.name+' from '+group.name}>Remove</button>}</li>)}</ul>}</div>}
    {canManage&&<div className="flex flex-wrap items-center gap-2"><select aria-label={'Add member to '+group.name} disabled={busy||!candidates.length} value={validSelection?selectedID:''} onChange={e=>setSelected(p=>({...p,[group.id]:e.target.value}))} className="border rounded-lg p-2 min-w-0 max-w-full"><option value="">{candidates.length?'Select regular user':'No eligible users'}</option>{candidates.map(u=><option key={u.id} value={String(u.id)}>{u.name}</option>)}</select><button type="button" disabled={busy||!validSelection} onClick={()=>mutate(group,Number(selectedID),'add_member')} className="bg-indigo-600 text-white rounded-lg p-2 disabled:opacity-50">Add member</button></div>}
   </article>;
  })}
 </section>;
}
