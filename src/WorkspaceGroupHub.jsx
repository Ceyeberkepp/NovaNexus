import React,{useEffect,useRef,useState} from 'react';
import {MessageCircle,RefreshCw,Send} from 'lucide-react';
import WorkspaceGroups from './WorkspaceGroups';

async function groupRequest(path,options={}){
 const res=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
 const data=await res.json().catch(()=>({}));
 if(!res.ok){const error=new Error(data.error||'Group conversation unavailable');error.status=res.status;throw error;}
 return data;
}
function nonce(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
}
export default function WorkspaceGroupHub(props){
 return <GroupHub key={String(props.user?.id)} {...props}/>;
}
function GroupHub({user,users}){
 const [tab,setTab]=useState('membership');
 return <div>
  <nav aria-label="Group sections" className="flex gap-2 px-4 pt-4 md:px-8">
   {[['membership','My Groups'],['conversations','Group Conversations']].map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)} className={'rounded-lg px-3 py-2 text-sm font-semibold '+(tab===id?'bg-indigo-100 text-indigo-700':'text-slate-600 hover:bg-slate-100')}>{label}</button>)}
  </nav>
  {tab==='membership'?<WorkspaceGroups user={user} users={users}/>:<GroupChatDirectory user={user}/>}
 </div>;
}
function GroupChatDirectory({user}){
 const [groups,setGroups]=useState([]),[selected,setSelected]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[loaded,setLoaded]=useState(false);
 const operation=useRef(null);
 async function run(group,enabled){
  if(operation.current)return;
  const controller=new AbortController();operation.current=controller;
  setBusy(true);setError('');
  let saved=false;
  try{
   if(group){
    await groupRequest('/api/admin/groups/chat',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({groupID:group.id,enabled}),signal:controller.signal});
    saved=true;
   }
   const data=await groupRequest('/api/groups/chats',{signal:controller.signal});
   if(!Array.isArray(data.groups))throw Error('Invalid group response');
   if(!controller.signal.aborted){setGroups(data.groups);setLoaded(true);setSelected(id=>data.groups.some(g=>g.id===id&&g.canChat)?id:null);}
  }catch(e){if(!controller.signal.aborted){
   // Fail closed on permission updates or directory fetch failures.
   setGroups([]);setSelected(null);setLoaded(false);
   setError(saved?'Permission saved, but groups could not be refreshed. Refresh to continue.':e.message);
  }}finally{if(operation.current===controller){operation.current=null;setBusy(false);}}
 }
 useEffect(()=>{run();return()=>{const current=operation.current;operation.current=null;current?.abort();};},[]);
 const current=groups.find(g=>g.id===selected&&g.canChat);
 return <section className="p-4 md:p-8 space-y-4">
  <div className="flex flex-wrap justify-between items-center gap-2"><h1 className="text-2xl font-bold flex gap-2 items-center"><MessageCircle size={24}/> Group Conversations</h1><button type="button" disabled={busy} onClick={()=>run()} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"><RefreshCw size={15}/>Refresh</button></div>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {busy&&!loaded&&<p role="status" className="text-sm text-slate-500">Loading conversations…</p>}
  {loaded&&!groups.length&&<p className="text-sm text-slate-500">No enabled group conversations are available.</p>}
  <div className="grid gap-3 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
   <div className="space-y-2">
    {groups.map(group=><article key={group.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
     <div className="flex items-center justify-between gap-2"><h2 className="font-semibold break-words min-w-0">{group.name}</h2>{group.canChat&&<button type="button" aria-pressed={selected===group.id} onClick={()=>setSelected(group.id)} className={'shrink-0 rounded-lg px-3 py-2 text-sm '+(selected===group.id?'bg-indigo-600 text-white':'bg-indigo-50 text-indigo-700')}>Open</button>}</div>
     {user?.role==='Admin'&&<><p className="text-xs text-slate-500">{!group.rosterVisible?'Roster hidden — chat unavailable.':group.enabled?(group.canChat?'Chat enabled':'Enabled; group membership required to read or send.'):'Chat disabled'}</p>
      <button type="button" disabled={busy||(!group.enabled&&!group.rosterVisible)} onClick={()=>run(group,!group.enabled)} className="rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50">{group.enabled?'Disable chat':'Enable chat'}</button></>}
    </article>)}
   </div>
   {current?<GroupConversation key={String(current.id)} group={current} user={user}/>:<div className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">Select an available group to open its conversation.{user?.role==='Admin'?' Chat requires explicit enablement, visible roster and group membership.':''}</div>}
  </div>
 </section>;
}

function GroupConversation({group,user}){
 const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[sending,setSending]=useState(false),[denied,setDenied]=useState(false);
 const lifecycle=useRef(null),sendLock=useRef(false),draftNonce=useRef(null),bottom=useRef(null),revision=useRef(0);
 const url='/api/groups/chat/messages?group='+encodeURIComponent(group.id);
 useEffect(()=>{
  const controller=new AbortController();lifecycle.current=controller;
  let timer;
  async function poll(){
   const version=revision.current;
   try{
    const data=await groupRequest(url,{signal:controller.signal});
    if(!controller.signal.aborted&&version===revision.current){if(!Array.isArray(data.messages))throw Error('Invalid conversation response');setMessages(data.messages);}
   }catch(e){
    if(controller.signal.aborted)return;
    if(e.status===401||e.status===403){setMessages([]);setDenied(true);setError('Group conversation access is no longer available.');controller.abort();return;}
    setError(e.message);
   }finally{if(!controller.signal.aborted)setLoading(false);}
   if(!controller.signal.aborted)timer=setTimeout(poll,5000);
  }
  poll();
  return()=>{controller.abort();clearTimeout(timer);if(lifecycle.current===controller)lifecycle.current=null;};
 },[url]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[messages.at(-1)?.id]);
 async function send(e){
  e.preventDefault();
  const text=draft.trim(),controller=lifecycle.current;
  if(!text||new TextEncoder().encode(text).length>4000||sendLock.current||denied||!controller||controller.signal.aborted)return;
  sendLock.current=true;setSending(true);setError('');
  try{
   if(draftNonce.current?.text!==text)draftNonce.current={text,nonce:nonce()};
   const data=await groupRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,nonce:draftNonce.current.nonce}),signal:controller.signal});
   if(!controller.signal.aborted){
    if(!data.message?.id)throw Error('Server did not confirm the message');
    revision.current++;
    setMessages(old=>[...old.filter(m=>m.id!==data.message.id),data.message].sort((a,b)=>a.id-b.id).slice(-100));
    setDraft('');draftNonce.current=null;
   }
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);controller.abort();}
   setError(e.message);
  }}finally{sendLock.current=false;if(!controller.signal.aborted)setSending(false);}
 }
 return <section aria-label={group.name+' conversation'} className="min-w-0 rounded-xl border border-slate-200 p-3 space-y-3">
  <h2 className="font-bold break-words">{group.name}</h2>
  <div className="max-h-[50dvh] min-h-[180px] overflow-y-auto rounded-lg bg-slate-50 p-3 space-y-2" aria-label="Messages">
   {loading?<p className="text-sm text-slate-500">Loading messages…</p>:!messages.length&&!denied?<p className="text-sm text-slate-500">No group messages yet.</p>:null}
   {messages.map(m=><article key={m.id} className={'rounded-lg p-2 max-w-[95%] '+(Number(m.sender)===Number(user.id)?'ml-auto bg-indigo-100':'bg-white border border-slate-100')}><div className="flex flex-wrap items-center gap-2"><strong className="text-xs text-slate-700">{m.senderName}</strong><time className="text-[11px] text-slate-500" dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time></div><p className="text-sm whitespace-pre-wrap break-words">{m.text}</p></article>)}<div ref={bottom}/>
  </div>
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  {!denied&&<form className="flex gap-2 items-end" onSubmit={send}><textarea aria-label="Group message" rows={2} maxLength={4000} value={draft} disabled={sending} onChange={e=>setDraft(e.target.value)} placeholder="Write a message" className="min-w-0 flex-1 rounded-lg border p-2 text-base"/><button type="submit" aria-label="Send group message" disabled={sending||!draft.trim()||new TextEncoder().encode(draft.trim()).length>4000} className="rounded-lg bg-indigo-600 text-white p-3 disabled:opacity-50"><Send size={18}/></button></form>}
 </section>;
}
