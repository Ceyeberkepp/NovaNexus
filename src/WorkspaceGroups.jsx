import React,{useEffect,useState} from 'react';
import {Users} from 'lucide-react';

// Non-admin group view. The server, not the displayed controls, authorizes
// every group and member mutation.
export default function WorkspaceGroups({user,users=[]}){
 const [groups,setGroups]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState({});
 async function refresh(signal){
  const response=await fetch('/api/admin/groups',{credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)throw Error('Groups unavailable');
  const data=await response.json();setGroups(data.groups||[]);
 }
 useEffect(()=>{const controller=new AbortController();refresh(controller.signal).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>controller.abort();},[user?.id]);
 async function mutate(group,userID,action){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/admin/groups',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({groupID:group.id,userID,action})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Group update failed');
   await refresh();setSelected(previous=>({...previous,[group.id]:''}));
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const member=id=>users.find(u=>Number(u.id)===Number(id));
 return <section className="p-4 md:p-8 space-y-5">
  <h1 className="text-2xl font-bold flex items-center gap-2"><Users size={24}/> My Groups</h1>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {!groups.length&&<p className="text-sm text-slate-500">No groups available.</p>}
  {groups.map(group=>{
   const canManage=!group.system_role&&((user?.role==='Manager'&&group.manager_manage_members)||(user?.role==='Team Lead'&&group.lead_manage_members));
   return <article key={group.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
    <div><h2 className="font-semibold">{group.name}</h2><p className="text-sm text-slate-500">{group.description}</p></div>
    {group.system_role&&<span className="text-xs font-bold text-indigo-600">System role group</span>}
    {!group.members_view?<p className="text-sm text-slate-500">The administrator has restricted roster visibility.</p>:<ul className="space-y-1">{group.members.map(id=><li key={id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-sm"><span>{member(id)?.name||'Member '+id}</span>{canManage&&member(id)?.role==='Regular'&&<button type="button" className="text-rose-700 font-semibold" disabled={busy} onClick={()=>mutate(group,id,'remove_member')}>Remove</button>}</li>)}</ul>}
    {canManage&&<div className="flex flex-wrap items-center gap-2"><select aria-label={'Add member to '+group.name} value={selected[group.id]||''} onChange={e=>setSelected(p=>({...p,[group.id]:e.target.value}))} className="border rounded-lg p-2 min-w-0"><option value="">Select regular user</option>{users.filter(u=>u.active!==false&&u.role==='Regular'&&!group.members.includes(u.id)).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select><button type="button" disabled={busy||!selected[group.id]} onClick={()=>mutate(group,Number(selected[group.id]),'add_member')} className="bg-indigo-600 text-white rounded-lg p-2 disabled:opacity-50">Add member</button></div>}
   </article>;
  })}
 </section>;
}
