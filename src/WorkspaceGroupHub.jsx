import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {MessageCircle,RefreshCw,Send,Paperclip,Search,Plus,Users,ChevronRight,Settings,Lock,ArrowDown,ChevronLeft} from 'lucide-react';
import {filterGroupDirectory,retainGroupSelection,validatedGroupId,selectConfirmedGroup,loadGroupDirectory,groupPaneVisibility} from './group-directory.mjs';
import ChatGifPicker from './ChatGifPicker';
import ChatDocumentPreview from './ChatDocumentPreview';
import ExpressionTabs from './ExpressionTabs';
import {GiphyMessage,useGiphyConfig} from './GiphyChat';
import {gifReference,parseGifReference} from './giphy-chat.mjs';
import {mergeGroupMessages,applyGroupEdits} from './group-message-revisions.mjs';
import {makeChatGifFile} from './chat-gifs.mjs';
import GroupMessageSearch from './GroupMessageSearch';
import GroupWorkspaceApps from './GroupWorkspaceApps';
import GroupExpressionPicker from './GroupExpressionPicker';
import {insertGroupEmoji} from './group-expression.mjs';
import {makeStickerFile} from './chat-stickers.mjs';
import {createGroupDraftStore} from './group-drafts.mjs';
import {countNewGroupMessages,isNearGroupLatest} from './group-conversation-scroll.mjs';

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
function GroupAvatar({group,size='md'}){
 const initials=String(group.name||'Group').trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]||'').join('').toUpperCase()||'G';
 const palettes=['bg-indigo-100 text-indigo-700','bg-violet-100 text-violet-700','bg-sky-100 text-sky-700','bg-emerald-100 text-emerald-700'];
 const tone=palettes[Math.abs(Number(group.id)||0)%palettes.length];
 return <span aria-hidden="true" className={'shrink-0 rounded-2xl grid place-items-center font-bold tracking-tight '+tone+' '+(size==='lg'?'w-14 h-14 text-xl':'w-11 h-11 text-sm')}>{initials}</span>;
}
function GroupHub({user,users=[],unreadByGroup={},refreshUnread}){
 const [groups,setGroups]=useState([]),[selected,setSelected]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[loaded,setLoaded]=useState(false);
 const [name,setName]=useState(''),[description,setDescription]=useState(''),[member,setMember]=useState(''),[initialMembers,setInitialMembers]=useState([]);
 const [groupQuery,setGroupQuery]=useState(''),[memberQuery,setMemberQuery]=useState(''),[createOpen,setCreateOpen]=useState(false);
 const [compact,setCompact]=useState(()=>typeof window!=='undefined'&&!!window.matchMedia?.('(max-width: 1023px)').matches);
 const [conversationOpen,setConversationOpen]=useState(false);
 useEffect(()=>{if(!window.matchMedia)return;const media=window.matchMedia('(max-width: 1023px)');const sync=()=>setCompact(media.matches);sync();media.addEventListener?.('change',sync);return()=>media.removeEventListener?.('change',sync);},[]);
 const operation=useRef(null),background=useRef(null),pendingCreated=useRef(null);
 const [notice,setNotice]=useState('');
 function applyDirectory(list){
  setGroups(list);setLoaded(true);
  const wanted=pendingCreated.current;
  const matched=selectConfirmedGroup(list,wanted,null);
  if(matched.confirmed){pendingCreated.current=null;setSelected(matched.selected);setConversationOpen(true);setNotice('Group created successfully.');}
  else {setSelected(id=>retainGroupSelection(list,id));if(wanted!==null)setNotice('Group saved. Waiting for it to appear in your directory.');}
 }
 const [drafts]=useState(()=>createGroupDraftStore());
 useEffect(()=>drafts.prune(groups.map(g=>g.id)),[groups,drafts]);
 async function refreshBackground(){
  if(document.visibilityState!=='visible'||operation.current||background.current)return;
  const controller=new AbortController();background.current=controller;
  try{
   const list=await loadGroupDirectory(after=>groupRequest('/api/collaboration/groups?after='+after,{signal:controller.signal}));
   if(!controller.signal.aborted&&background.current===controller&&!operation.current){
    applyDirectory(list);
   }
  }catch(e){if(!controller.signal.aborted&&(e.status===401||e.status===403)){setGroups([]);setSelected(null);setLoaded(false);setError('Group access is no longer available.');}}
  finally{if(background.current===controller)background.current=null;}
 }
 async function run(method,body){
  if(operation.current)return false;
  background.current?.abort();background.current=null;
  const controller=new AbortController();operation.current=controller;setBusy(true);setError('');setNotice('');
  let saved=false;
  try{
   if(method){
    const result=await groupRequest('/api/collaboration/groups',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
    saved=true;if(method==='POST'){
     const id=validatedGroupId(result.id);
     if(id===null){setNotice('The server accepted the create request but did not confirm a group ID. Refresh before trying again.');}
     else pendingCreated.current=id;
    }
   }
   const list=await loadGroupDirectory(after=>groupRequest('/api/collaboration/groups?after='+after,{signal:controller.signal}));
   if(!controller.signal.aborted){applyDirectory(list);refreshUnread?.();}
   return true;
  }catch(e){if(!controller.signal.aborted){setError(saved?'Change saved, but groups could not be refreshed. Refresh to continue.':e.message);if(saved||!method||e.status===401||e.status===403){setGroups([]);setSelected(null);setLoaded(false);}}return saved;}
  finally{if(operation.current===controller){operation.current=null;setBusy(false);}}
 }
 useEffect(()=>{
  run();
  const timer=setInterval(refreshBackground,12000);
  window.addEventListener('focus',refreshBackground);document.addEventListener('visibilitychange',refreshBackground);
  return()=>{clearInterval(timer);window.removeEventListener('focus',refreshBackground);document.removeEventListener('visibilitychange',refreshBackground);const current=operation.current;operation.current=null;current?.abort();background.current?.abort();background.current=null;};
 },[]);
 const current=groups.find(g=>g.id===selected);
 const panes=groupPaneVisibility(compact,conversationOpen,!!current);
 const owns=current&&Number(current.owner)===Number(user.id);
 const memberIds=new Set((current?.members||[]).map(Number));
 const initialCandidates=users.filter(u=>u.active!==false&&Number(u.id)!==Number(user.id));
 const visibleMembers=filterGroupDirectory(initialCandidates,memberQuery,['name','email']);
 const visibleGroups=filterGroupDirectory(groups,groupQuery,['name','description']);
 const candidates=users.filter(u=>u.active!==false&&!memberIds.has(Number(u.id)));
 const display=id=>users.find(u=>Number(u.id)===Number(id))?.name||'Member '+id;
 const button='rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-50';
 return <section className="min-h-full bg-gradient-to-b from-indigo-50/60 to-slate-50 p-3 sm:p-5 lg:p-8 space-y-5">
  <header className="rounded-2xl border border-indigo-100 bg-white shadow-sm px-5 py-5 sm:px-7 flex flex-wrap items-center justify-between gap-4">
   <div className="flex items-center gap-4 min-w-0"><div className="shrink-0 grid place-items-center w-12 h-12 rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-200"><Users size={25}/></div><div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight text-slate-900">Groups</h1><p className="text-sm text-slate-500">Private spaces for team conversations and shared work.</p></div></div>
   <div className="flex items-center gap-2"><button type="button" disabled={busy} onClick={()=>run()} className={button+' bg-white flex items-center gap-2 text-slate-600'}><RefreshCw size={15}/> Refresh</button><button type="button" aria-expanded={createOpen} onClick={()=>{setConversationOpen(false);setCreateOpen(v=>!v)}} className="rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-sm font-semibold shadow-sm flex items-center gap-2"><Plus size={17}/>{createOpen?'Close':'New group'}</button></div>
  </header>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {notice&&<p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800">{notice}</p>}
  {busy&&!loaded&&<p role="status" className="text-sm text-slate-500">Loading groups…</p>}
  <div className="grid gap-5 lg:grid-cols-[minmax(255px,330px)_minmax(0,1fr)] items-start">
   {panes.directory&&<aside className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm p-3 sm:p-4 space-y-3">
    <div className="flex items-center justify-between gap-3 px-1"><h2 className="font-semibold text-slate-800">Your groups</h2>{loaded&&<span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{groups.length}</span>}</div>
    {createOpen&&<form className="border border-indigo-100 bg-indigo-50/50 rounded-xl p-3 space-y-3" onSubmit={async e=>{e.preventDefault();if(await run('POST',{name,description,memberIDs:initialMembers})){setName('');setDescription('');setInitialMembers([]);setMemberQuery('');setGroupQuery('');setCreateOpen(false);}}}>
     <h3 className="font-semibold text-slate-800">Create group</h3><input aria-label="Group name" placeholder="Group name" required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} className="w-full rounded-lg border p-2 text-base"/>
     <input aria-label="Description" placeholder="Description (optional)" maxLength={500} value={description} onChange={e=>setDescription(e.target.value)} className="w-full rounded-lg border p-2 text-base"/>
     <fieldset className="rounded-lg border p-2" disabled={busy}><legend className="px-1 text-sm font-semibold">Choose members ({initialMembers.length}/100)</legend><input aria-label="Search members" placeholder="Find members" value={memberQuery} onChange={e=>setMemberQuery(e.target.value)} className="w-full rounded border p-2 text-sm mb-2"/><div className="max-h-40 overflow-y-auto space-y-1">{visibleMembers.length?visibleMembers.map(u=><label key={u.id} className="flex items-center gap-2 p-1 text-sm"><input type="checkbox" checked={initialMembers.includes(Number(u.id))} disabled={initialMembers.length>=100&&!initialMembers.includes(Number(u.id))} onChange={e=>setInitialMembers(previous=>e.target.checked?[...previous,Number(u.id)]:previous.filter(id=>id!==Number(u.id)))}/><span className="break-words">{u.name}</span></label>):<p className="text-sm text-slate-500">{initialCandidates.length?'No matching members.':'No other active members available.'}</p>}</div></fieldset>
     <button type="submit" disabled={busy||name.trim().length<2} className="w-full bg-indigo-600 rounded-lg text-white px-3 py-2.5 text-sm font-semibold disabled:opacity-50">Create group</button>
    </form>}
    {loaded&&!groups.length&&<div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center"><MessageCircle size={25} className="mx-auto mb-2 text-slate-400"/><p className="text-sm text-slate-600">No groups yet.</p><button type="button" onClick={()=>setCreateOpen(true)} className="text-sm text-indigo-700 font-semibold mt-2">Create your first group</button></div>}
    {loaded&&groups.length>0&&<div className="relative"><Search size={17} className="absolute left-3 top-3 text-slate-400"/><input aria-label="Search groups" placeholder="Find groups" value={groupQuery} onChange={e=>setGroupQuery(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-indigo-300"/></div>}
    {loaded&&groups.length>0&&!visibleGroups.length&&<p className="text-sm text-slate-500">No matching groups.</p>}
    <div className="space-y-2 max-h-[60dvh] lg:max-h-[65dvh] overflow-y-auto">{visibleGroups.map(g=><button key={g.id} type="button" aria-pressed={g.id===selected} className={'flex items-center gap-3 w-full text-left rounded-xl border px-3 py-3 transition-colors '+(g.id===selected?'border-indigo-300 bg-indigo-50 ring-1 ring-indigo-100':'border-transparent bg-white hover:bg-slate-50')} onClick={()=>{pendingCreated.current=null;setSelected(g.id);setConversationOpen(true);setMember('');setNotice('');}}><GroupAvatar group={g}/><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-900">{g.name}</strong><span className="block text-xs text-slate-500 mt-0.5">{g.members.length} members{Number(g.owner)===Number(user.id)?' · Owner':''}</span>{g.description&&<span className="block truncate text-xs text-slate-400 mt-0.5">{g.description}</span>}</span>{unreadByGroup[g.id]>0?<span aria-label={unreadByGroup[g.id]+' unread messages'} className="shrink-0 rounded-full bg-indigo-600 px-2 py-1 text-xs font-bold text-white">{unreadByGroup[g.id]>99?'99+':unreadByGroup[g.id]}</span>:<ChevronRight size={16} className="shrink-0 text-slate-400"/>}</button>)}</div>
   </aside>}
   {panes.conversation&&(current?<div className="space-y-4 min-w-0">
    {compact&&<button type="button" onClick={()=>setConversationOpen(false)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-indigo-700"><ChevronLeft size={18}/> All groups</button>}
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm flex items-center gap-4"><GroupAvatar group={current} size="lg"/><div className="min-w-0 flex-1"><h2 className="text-xl font-bold text-slate-900 break-words">{current.name}</h2><p className="text-sm text-slate-500 break-words">{current.description||'Private collaboration group'}</p><p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Lock size={12}/>{current.members.length} members · {owns?'You are the owner':'Member'}</p></div></div>
    <details className="border border-slate-200 bg-white shadow-sm rounded-xl p-4"><summary className="font-semibold text-slate-800 cursor-pointer"><Users size={17} className="inline mr-2 text-indigo-600"/>Members ({current.members.length})</summary>
      <ul className="space-y-1 mt-3">{current.members.map(id=><li key={id} className="flex justify-between gap-2 items-center text-sm"><span>{display(id)}{Number(id)===Number(current.owner)?' · Owner':''}</span>{owns&&Number(id)!==Number(current.owner)&&<div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} disabled={busy||users.find(u=>Number(u.id)===Number(id))?.active===false} onClick={()=>{if(window.confirm('Transfer ownership to '+display(id)+'? You will remain a member but lose group management access.'))run('PATCH',{groupID:current.id,userID:Number(id),action:'transfer_owner'});}}>Make owner</button><button type="button" className={button+' text-rose-700'} disabled={busy} onClick={()=>{if(window.confirm('Remove '+display(id)+' from this private group? They will lose access to its conversation and files.'))run('PATCH',{groupID:current.id,userID:Number(id),action:'remove_member'});}}>Remove</button></div>}</li>)}</ul>
      {owns?<div className="flex flex-wrap gap-2 mt-3"><select aria-label="Add group member" value={member} onChange={e=>setMember(e.target.value)} className="min-w-0 border rounded-lg p-2"><option value="">Select member</option>{candidates.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select><button type="button" disabled={busy||!member} className={button} onClick={async()=>{if(await run('PATCH',{groupID:current.id,userID:Number(member),action:'add_member'}))setMember('');}}>Add member</button></div>:<button type="button" disabled={busy} className={button+' mt-3 text-rose-700'} onClick={()=>{if(window.confirm('Leave this group?'))run('PATCH',{groupID:current.id,userID:Number(user.id),action:'leave'});}}>Leave group</button>}
    </details>
    {owns&&<GroupSettings key={String(current.id)+':'+String(current.owner)} group={current} busy={busy} run={run}/>}
    <GroupConversation key={String(current.id)} group={current} user={user} refreshUnread={refreshUnread} drafts={drafts}/>
   </div>:<div className="border border-slate-200 bg-white rounded-2xl shadow-sm min-h-[310px] grid place-items-center p-8"><div className="text-center max-w-sm"><div className="mx-auto w-16 h-16 rounded-2xl bg-indigo-50 grid place-items-center text-indigo-600"><MessageCircle size={31}/></div><h2 className="mt-4 text-lg font-semibold text-slate-800">Choose a conversation</h2><p className="mt-1 text-sm text-slate-500">Select a group from your directory or create a new one.</p></div></div>)}
  </div>
 </section>;
}

function GroupSettings({group,busy,run}){
 const [editName,setEditName]=useState(group.name),[editDescription,setEditDescription]=useState(group.description),[confirmation,setConfirmation]=useState(''),[confirmDelete,setConfirmDelete]=useState(false);
 useEffect(()=>{setEditName(group.name);setEditDescription(group.description);setConfirmation('');setConfirmDelete(false);},[group.name,group.description]);
 return <details className="rounded-xl border border-slate-200 bg-white shadow-sm p-4"><summary className="font-semibold text-slate-800 cursor-pointer"><Settings size={17} className="inline mr-2 text-indigo-600"/>Group settings</summary>
  <form className="space-y-2 mt-3" onSubmit={async e=>{e.preventDefault();await run('PATCH',{groupID:group.id,action:'update_details',name:editName,description:editDescription});}}>
   <label className="block text-sm">Group name<input required minLength={2} maxLength={100} value={editName} onChange={e=>setEditName(e.target.value)} className="block w-full rounded-lg border p-2 text-base"/></label>
   <label className="block text-sm">Description<textarea maxLength={500} value={editDescription} onChange={e=>setEditDescription(e.target.value)} className="block w-full rounded-lg border p-2 text-base"/></label>
   <button type="submit" disabled={busy||editName.trim().length<2||(editName===group.name&&editDescription===group.description)} className="rounded-lg bg-indigo-600 text-white px-3 py-2 text-sm disabled:opacity-50">Save details</button>
  </form>
  <div className="border-t mt-4 pt-3"><button type="button" disabled={busy} onClick={()=>{setConfirmDelete(v=>!v);setConfirmation('');}} className="text-rose-700 text-sm font-semibold">{confirmDelete?'Cancel deletion':'Delete group'}</button>
   {confirmDelete&&<form className="space-y-2 mt-2" onSubmit={async e=>{e.preventDefault();if(confirmation===group.name)await run('PATCH',{groupID:group.id,action:'delete_group',confirmName:confirmation});}}>
    <p role="alert" className="text-sm text-rose-700">Permanently deletes this group and its messages for all members. This cannot be undone.</p>
    <label className="block text-sm">Type the exact group name: <strong>{group.name}</strong><input value={confirmation} onChange={e=>setConfirmation(e.target.value)} className="block w-full rounded-lg border p-2"/></label>
    <button type="submit" disabled={busy||confirmation!==group.name} className="rounded-lg bg-rose-700 text-white px-3 py-2 text-sm disabled:opacity-50">Permanently delete group</button>
   </form>}
  </div></details>;
}

function GroupConversation({group,user,refreshUnread,drafts}){
 const [messages,setMessages]=useState([]),[draft,setDraftState]=useState(()=>drafts.get(group.id).text),[error,setError]=useState(''),[loading,setLoading]=useState(true),[sending,setSending]=useState(false),[denied,setDenied]=useState(false);
 const [priority,setPriorityState]=useState(()=>drafts.get(group.id).priority||'normal'),[editing,setEditing]=useState(null),[savingEdit,setSavingEdit]=useState(false);
 const editLock=useRef(false);
 function setDraft(text){drafts.set(group.id,text,priority);setDraftState(text);}
 function setPriority(value){drafts.set(group.id,draft,value);setPriorityState(value);}
 useEffect(()=>{if(denied){drafts.clear(group.id);setDraftState('');setPriorityState('normal');setEditing(null);}},[denied,group.id,drafts]);
 const giphyConfig=useGiphyConfig('group'),gifRetry=useRef(null);
 const [gifOpen,setGifOpen]=useState(false),[expression,setExpression]=useState(null),[stickerBusy,setStickerBusy]=useState(false);
 const expressionMode=gifOpen?'gif':expression;
 const chooseExpression=mode=>{setGifOpen(mode==='gif');setExpression(mode==='gif'?null:mode)};
 const draftInput=useRef(null),stickerLock=useRef(false);
 function pickEmoji(glyph){
  const field=draftInput.current,selection=insertGroupEmoji(draft,glyph,field?.selectionStart??draft.length,field?.selectionEnd??draft.length);
  if(!selection){setError('Message exceeds 4000 bytes or has an invalid selection.');return;}
  setDraft(selection.text);setExpression(null);setError('');
  requestAnimationFrame(()=>{if(field&&draftInput.current===field){field.focus();field.setSelectionRange(selection.caret,selection.caret);}});
 }
 async function pickSticker(id){
  if(stickerLock.current||uploadLock.current||pendingFile||denied)return;
  stickerLock.current=true;setStickerBusy(true);setError('');
  try{const file=await makeStickerFile(id);if(lifecycle.current&&!lifecycle.current.signal.aborted){setExpression(null);await uploadFile({file,nonce:nonce()});}}
  catch(e){if(lifecycle.current&&!lifecycle.current.signal.aborted)setError(e.message);}
  finally{stickerLock.current=false;if(lifecycle.current&&!lifecycle.current.signal.aborted)setStickerBusy(false);}
 }
 const [showSearch,setShowSearch]=useState(false),[showFiles,setShowFiles]=useState(false),[showApps,setShowApps]=useState(false);
 const [uploading,setUploading]=useState(false),[pendingFile,setPendingFile]=useState(null);
 const attachmentInput=useRef(null),uploadLock=useRef(false);
 const [hasOlder,setHasOlder]=useState(false),[loadingOlder,setLoadingOlder]=useState(false);
 const [awayFromLatest,setAwayFromLatest]=useState(false),[newMessages,setNewMessages]=useState(0);
 const pollCursor=useRef(0),editCursor=useRef(null),catchingUp=useRef(false),olderLock=useRef(false),anchor=useRef(null);
 const mergeMessages=mergeGroupMessages;
 const lifecycle=useRef(null),sendLock=useRef(false),bottom=useRef(null),viewport=useRef(null),followLatest=useRef(true),latest=useRef(0),marked=useRef(0),marking=useRef(false);
 const url='/api/collaboration/groups/messages?group='+encodeURIComponent(group.id);
 useEffect(()=>{
  const controller=new AbortController();lifecycle.current=controller;
  let timer;
  async function poll(){
   const cursor=pollCursor.current,editsAfter=editCursor.current;let delay=5000;
   try{
    const data=await groupRequest(url+(cursor?'&after='+encodeURIComponent(cursor):'')+(editsAfter===null?'':'&editAfter='+encodeURIComponent(editsAfter)),{signal:controller.signal});
    if(!controller.signal.aborted){
     if(!Array.isArray(data.messages)||typeof data.hasMore!=='boolean'||!Array.isArray(data.edits)||!Number.isSafeInteger(data.editCursor)||data.editCursor<0||(editsAfter!==null&&data.editCursor<editsAfter)||typeof data.hasMoreEdits!=='boolean')throw Error('Invalid conversation response');
     editCursor.current=data.editCursor;
     if(!cursor)setHasOlder(data.hasMore);
     catchingUp.current=!!cursor&&data.hasMore;if(catchingUp.current||data.hasMoreEdits)delay=500;
     if(data.messages.length)pollCursor.current=Number(data.messages.at(-1).id);
     if(data.messages.length||data.edits.length||!cursor)setMessages(previous=>applyGroupEdits(mergeMessages(previous,data.messages),data.edits));
     if(!catchingUp.current)void markRead();
    }
   }catch(e){
    if(controller.signal.aborted)return;
    if(e.status===401||e.status===403){refreshUnread?.();setMessages([]);setDenied(true);setError('Group conversation access is no longer available.');controller.abort();return;}
    setError(e.message);
   }finally{if(!controller.signal.aborted)setLoading(false);}
   if(!controller.signal.aborted)timer=setTimeout(poll,delay);
  }
  poll();
  return()=>{controller.abort();clearTimeout(timer);if(lifecycle.current===controller)lifecycle.current=null;};
 },[url]);
 function nearEnd(){const el=viewport.current;return !!el&&isNearGroupLatest(el);}
 function updateScrollPosition(){
  const near=nearEnd();followLatest.current=near;setAwayFromLatest(!near);
  if(near){setNewMessages(0);void markRead();}
 }
 function jumpToLatest(){
  const el=viewport.current;if(!el)return;
  followLatest.current=true;anchor.current=null;el.scrollTop=el.scrollHeight;setAwayFromLatest(false);setNewMessages(0);void markRead();
 }
 async function markRead(){
  const controller=lifecycle.current,through=latest.current;
  if(!controller||controller.signal.aborted||denied||catchingUp.current||through>pollCursor.current||document.visibilityState!=='visible'||!nearEnd()||!through||through<=marked.current||marking.current)return;
  marking.current=true;
  try{
   await groupRequest('/api/collaboration/groups/unread',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({group:group.id,through}),signal:controller.signal});
   if(!controller.signal.aborted){marked.current=Math.max(marked.current,through);refreshUnread?.();}
  }catch{}finally{marking.current=false;}
 }
 useLayoutEffect(()=>{
  const previousLatest=latest.current;
   latest.current=Number(messages.at(-1)?.id)||0;
  const el=viewport.current;
  if(anchor.current&&el){el.scrollTop=anchor.current.top+(el.scrollHeight-anchor.current.height);anchor.current=null;}
  else if(followLatest.current&&el)el.scrollTop=el.scrollHeight;
   if(el){const near=nearEnd();followLatest.current=near;setAwayFromLatest(!near);
    if(near)setNewMessages(0);
    else {const added=countNewGroupMessages(messages,previousLatest);if(added)setNewMessages(n=>n+added);}
   }
  void markRead();
 },[messages]);
 async function loadOlder(){
  const controller=lifecycle.current,before=Number(messages[0]?.id);
  if(!controller||controller.signal.aborted||!before||!hasOlder||olderLock.current)return;
  olderLock.current=true;setLoadingOlder(true);setError('');
  try{
   const data=await groupRequest(url+'&before='+encodeURIComponent(before),{signal:controller.signal});
   if(controller.signal.aborted)return;
   if(!Array.isArray(data.messages)||typeof data.hasMore!=='boolean'||!Number.isSafeInteger(data.editCursor))throw Error('Invalid conversation response');
   if(editCursor.current!==null&&data.editCursor<editCursor.current)throw Error('Conversation changed while loading history. Retry loading older messages.');
   const el=viewport.current;
   if(data.messages.length&&el){anchor.current={height:el.scrollHeight,top:el.scrollTop};followLatest.current=false;}
   setHasOlder(data.hasMore);
   setMessages(previous=>mergeMessages(previous,data.messages));
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);refreshUnread?.();controller.abort();}
   setError(e.message);
  }}finally{olderLock.current=false;if(!controller.signal.aborted)setLoadingOlder(false);}
 }
 useEffect(()=>{
  const visible=()=>void markRead();
  window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
  return()=>{window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);};
 },[group.id,denied]);
 async function uploadFile(item){
  const controller=lifecycle.current;
  if(!item||uploadLock.current||denied||!controller||controller.signal.aborted)return;
  if(!item.file.size||item.file.size>10*1024*1024){setError('Select a file from 1 byte to 10 MB.');setPendingFile(null);return;}
  uploadLock.current=true;setUploading(true);setError('');setPendingFile(item);
  try{
   const form=new FormData();form.append('file',item.file,item.file.name);form.append('nonce',item.nonce);
   const data=await groupRequest('/api/collaboration/groups/attachment?group='+encodeURIComponent(group.id),{method:'POST',body:form,signal:controller.signal});
   if(!controller.signal.aborted){
    if(!data.message?.id||!data.message?.attachment)throw Error('Server did not confirm attachment');
    setMessages(old=>mergeMessages(old,[data.message]));setPendingFile(null);
   }
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);setPendingFile(null);refreshUnread?.();controller.abort();}
   setError(e.message);
  }}finally{uploadLock.current=false;if(!controller.signal.aborted)setUploading(false);}
 }
 async function sendGiphy(id){
  const controller=lifecycle.current;
  if(!giphyConfig.key||sendLock.current||denied||!controller||controller.signal.aborted)return;
  sendLock.current=true;setSending(true);setError('');
  try{
   const text=gifReference(id);
   if(gifRetry.current?.id!==id)gifRetry.current={id,nonce:nonce()};
   const data=await groupRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,nonce:gifRetry.current.nonce}),signal:controller.signal});
   if(!controller.signal.aborted){
    if(!data.message?.id)throw Error('Server did not confirm GIF');
    setMessages(old=>mergeMessages(old,[data.message]));setGifOpen(false);gifRetry.current=null;
   }
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);controller.abort();}
   setError(e.message);
  }}finally{sendLock.current=false;if(!controller.signal.aborted)setSending(false);}
 }
 async function send(e){
  e.preventDefault();
  const text=draft.trim(),controller=lifecycle.current;
  if(!text||new TextEncoder().encode(text).length>4000||sendLock.current||denied||!controller||controller.signal.aborted)return;
  sendLock.current=true;setSending(true);setError('');
  try{
   const retryNonce=drafts.rememberNonce(group.id,text,nonce,priority);
   const data=await groupRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,nonce:retryNonce,priority}),signal:controller.signal});
   if(!controller.signal.aborted){
    if(!data.message?.id)throw Error('Server did not confirm the message');
    setMessages(old=>mergeMessages(old,[data.message]));
    setDraft('');setPriorityState('normal');
   }
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);controller.abort();}
   setError(e.message);
  }}finally{sendLock.current=false;if(!controller.signal.aborted)setSending(false);}
 }
 async function saveEdit(){
  const controller=lifecycle.current,current=editing;
  if(!current||editLock.current||denied||!controller||controller.signal.aborted||!current.text.trim()||new TextEncoder().encode(current.text.trim()).length>4000)return;
  editLock.current=true;setSavingEdit(true);setError('');
  try{
   const data=await groupRequest(url,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:current.id,text:current.text.trim(),priority:current.priority,revision:current.revision}),signal:controller.signal});
   if(!controller.signal.aborted){if(String(data.message?.id)!==String(current.id)||!Number.isSafeInteger(data.message.revision)||data.message.revision<=current.revision)throw Error('Server did not confirm edit');setMessages(old=>applyGroupEdits(old,[data.message]));setEditing(null);}
  }catch(e){if(!controller.signal.aborted){
   if(e.status===401||e.status===403){setMessages([]);setDenied(true);controller.abort();refreshUnread?.();}
   else if(e.status===409){setEditing(null);setError('Message changed or cannot be edited. Reopen editing using the latest version.');}
   else setError(e.message);
  }}finally{editLock.current=false;if(!controller.signal.aborted)setSavingEdit(false);}
 }
 return <section aria-label={group.name+' conversation'} className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm p-3 sm:p-5 space-y-4">
  <div className="flex justify-between items-center gap-2"><h2 className="font-semibold text-slate-800">Conversation</h2>{!denied&&<div className="flex flex-wrap justify-end gap-2"><button type="button" aria-label="Group apps" aria-expanded={showApps} onClick={()=>{setShowFiles(false);setShowSearch(false);setShowApps(v=>!v);}} className="rounded-lg border p-2 text-indigo-700 text-sm">Apps</button><button type="button" aria-label="Shared group files" aria-expanded={showFiles} onClick={()=>{setShowApps(false);setShowSearch(false);setShowFiles(v=>!v);}} className="rounded-lg border p-2 text-indigo-700 flex items-center gap-1"><Paperclip size={18}/> Files</button><button type="button" aria-label="Search group history" aria-expanded={showSearch} onClick={()=>{setShowApps(false);setShowFiles(false);setShowSearch(v=>!v);}} className="rounded-lg border p-2 text-indigo-700"><Search size={18}/></button></div>}</div>
  {!denied&&showApps&&<GroupWorkspaceApps key={String(group.id)} group={group}/>}
  {!denied&&(showSearch||showFiles)&&<GroupMessageSearch key={showFiles?"files":"search"} group={group} filesOnly={showFiles} giphyConfig={giphyConfig} onDenied={()=>{setMessages([]);setDenied(true);setShowSearch(false);setShowFiles(false);setError('Group conversation access is no longer available.');lifecycle.current?.abort();refreshUnread?.();}}/>}
  <div ref={viewport} style={{overflowAnchor:'none'}} onScroll={updateScrollPosition} className="max-h-[55dvh] min-h-[260px] overflow-y-auto overscroll-contain rounded-xl border border-slate-100 bg-slate-50/80 p-3 sm:p-4 space-y-3" aria-label="Messages">
   {!denied&&hasOlder&&<button type="button" disabled={loadingOlder} onClick={loadOlder} className="block mx-auto rounded-lg border bg-white px-3 py-2 text-sm text-indigo-700 disabled:opacity-50">{loadingOlder?'Loading…':'Load older messages'}</button>}
   {loading?<p className="text-sm text-slate-500">Loading messages…</p>:!messages.length&&!denied?<p className="text-sm text-slate-500">No group messages yet.</p>:null}
   {messages.map(m=><article key={m.id} className={'rounded-lg p-2 max-w-[95%] '+(Number(m.sender)===Number(user.id)?'ml-auto bg-indigo-100':'bg-white border border-slate-100')}><div className="flex flex-wrap items-center gap-2"><strong className="text-xs text-slate-700">{m.senderName}</strong><time className="text-[11px] text-slate-500" dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time>{m.revision>0&&<span className="text-[11px] text-slate-500">Edited</span>}{['important','urgent'].includes(m.priority)&&<span className={'rounded px-1.5 py-0.5 text-xs font-semibold '+(m.priority==='urgent'?'bg-rose-100 text-rose-800':'bg-amber-100 text-amber-800')}>{m.priority==='urgent'?'Urgent':'Important'}</span>}</div>{editing?.id===m.id?<div className="space-y-2 mt-2"><textarea aria-label="Edit group message" value={editing.text} onChange={e=>setEditing(old=>({...old,text:e.target.value}))} disabled={savingEdit} maxLength={4000} rows={2} className="w-full rounded border bg-white p-2 text-base"/><div className="flex flex-wrap gap-2 items-center"><label className="text-xs">Priority <select value={editing.priority} onChange={e=>setEditing(old=>({...old,priority:e.target.value}))} disabled={savingEdit} className="rounded border bg-white p-1"><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select></label><button type="button" disabled={savingEdit||!editing.text.trim()||new TextEncoder().encode(editing.text.trim()).length>4000} onClick={saveEdit} className="rounded bg-indigo-600 px-2 py-1 text-xs text-white disabled:opacity-50">Save edit</button><button type="button" disabled={savingEdit} onClick={()=>setEditing(null)} className="text-xs underline">Cancel</button></div></div>:<><div className="text-sm whitespace-pre-wrap break-words"><GiphyMessage text={m.text} config={giphyConfig}/></div>{!denied&&Number(m.sender)===Number(user.id)&&!m.attachment&&!parseGifReference(m.text)&&!editing&&<button type="button" className="mt-1 text-xs text-indigo-700 underline" onClick={()=>setEditing({id:m.id,text:m.text,priority:m.priority||'normal',revision:m.revision||0})}>Edit</button>}</>}{m.attachment&&['image/jpeg','image/png','image/gif','image/webp'].includes(m.attachment.type)&&<img loading="lazy" src={'/api/collaboration/groups/attachment?group='+encodeURIComponent(group.id)+'&id='+encodeURIComponent(m.id)+'&preview=1'} alt={m.attachment.name} className="nexus-chat-media-preview mt-2"/>}{m.attachment&&<ChatDocumentPreview key={m.attachment.url} attachment={{...m.attachment,url:'/api/collaboration/groups/attachment?group='+encodeURIComponent(group.id)+'&id='+encodeURIComponent(m.id)}}/>}{m.attachment&&<a href={'/api/collaboration/groups/attachment?group='+encodeURIComponent(group.id)+'&id='+encodeURIComponent(m.id)} download className={'inline-flex items-center gap-1 mt-1 text-sm text-indigo-700 underline break-all'+(['image/jpeg','image/png','image/gif','image/webp'].includes(m.attachment.type)?' nexus-chat-media-caption':'')}><Paperclip size={14}/>{m.attachment.name} ({Math.ceil(m.attachment.size/1024)} KB)</a>}</article>)}<div ref={bottom}/>
  </div>
  {!denied&&awayFromLatest&&<div className="flex justify-center"><button type="button" onClick={jumpToLatest} className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 shadow-sm focus-visible:outline-2 focus-visible:outline-indigo-600"><ArrowDown size={16}/><span aria-live="polite">{newMessages?newMessages+' new '+(newMessages===1?'message':'messages')+' — Jump to latest':'Jump to latest'}</span></button></div>}
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  {!denied&&pendingFile&&<div className="flex flex-wrap items-center gap-2 text-sm"><span className="break-all">{pendingFile.file.name}</span>{uploading?<span role="status">Uploading…</span>:<><button type="button" className="text-indigo-700 font-semibold" onClick={()=>uploadFile(pendingFile)}>Retry</button><button type="button" onClick={()=>setPendingFile(null)} className="text-slate-600">Discard</button></>}</div>}
  {!denied&&expressionMode&&<ExpressionTabs mode={expressionMode} onChange={chooseExpression} onClose={()=>chooseExpression(null)} disabled={uploading||!!pendingFile||stickerBusy}/>}
  {!denied&&expression&&<GroupExpressionPicker key={expression} mode={expression} disabled={sending||stickerBusy||(expression==='sticker'&&(uploading||!!pendingFile))} onEmoji={pickEmoji} onSticker={pickSticker} onClose={()=>setExpression(null)}/>}
  {!denied&&gifOpen&&<ChatGifPicker disabled={uploading||!!pendingFile||sending} config={giphyConfig} onGiphy={sendGiphy} onClose={()=>setGifOpen(false)} onChoose={id=>{if(uploadLock.current||pendingFile)return;try{const file=makeChatGifFile(id);setGifOpen(false);void uploadFile({file,nonce:nonce()});}catch(e){setError(e.message);}}}/>}
  {!denied&&<div className="flex items-center justify-end gap-2 text-xs text-slate-600"><label htmlFor="group-message-priority">Priority</label><select id="group-message-priority" value={priority} disabled={sending} onChange={e=>setPriority(e.target.value)} className="rounded border bg-white px-2 py-1"><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select></div>}
  {!denied&&<form className="flex flex-wrap sm:flex-nowrap gap-2 items-end" onSubmit={send}><button type="button" aria-label="Expressions (emoji, GIFs and stickers)" title="Expressions" aria-expanded={!!expressionMode} disabled={sending} onClick={()=>chooseExpression(expressionMode?null:'emoji')} className="rounded-lg border px-3 py-2 text-lg text-indigo-700 disabled:opacity-50"><span aria-hidden="true">☺ <small>▾</small></span></button><input type="file" ref={attachmentInput} className="hidden" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void uploadFile({file,nonce:nonce()});}}/><button type="button" aria-label="Attach file to group" title="Attach file (up to 10 MB)" disabled={uploading||!!pendingFile||stickerBusy} onClick={()=>attachmentInput.current?.click()} className="rounded-lg border p-3 text-indigo-700 disabled:opacity-50"><Paperclip size={18}/></button><textarea ref={draftInput} aria-label="Group message" rows={2} maxLength={4000} value={draft} disabled={sending} onChange={e=>setDraft(e.target.value)} placeholder="Write a message" className="min-w-0 flex-1 rounded-lg border p-2 text-base"/><button type="submit" aria-label="Send group message" disabled={sending||!draft.trim()||new TextEncoder().encode(draft.trim()).length>4000} className="rounded-lg bg-indigo-600 text-white p-3 disabled:opacity-50"><Send size={18}/></button></form>}
 </section>;
}




