import {T,LanguageSelect,useLocale} from './LocaleProvider';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useRoomContext,useLocalParticipant} from '@livekit/components-react';
import {RoomEvent,Track} from 'livekit-client';
import {Disc,Square,Users,Cast,Monitor,MoreVertical,Settings,Link2,DoorOpen,Plus,Trash2,ArrowLeft,Activity,Grid2X2,Pencil,ShieldCheck,Hand,MessageCircle} from 'lucide-react';

export default function MeetingExtras({shareUrl,roomId,maxParticipants,user,isHost,hostSecurity=false,onOpenSettings,onSwitchBreakout,activeBreakoutId=0,meetingView='gallery',onViewChange,guestDisplayName,onGuestNameChange,expanded=false,onClose}){
 const {t:translate,locale}=useLocale();
 const room=useRoomContext();
 const {isScreenShareEnabled}=useLocalParticipant();
 const [shareBusy,setShareBusy]=useState(false);
 const mobileAction=detail=>{setExpanded(false);window.dispatchEvent(new CustomEvent('novanexus:mobile-meeting-action',{detail}));};
 async function toggleShare(){
  if(shareBusy)return;
  if(!isScreenShareEnabled&&!navigator.mediaDevices?.getDisplayMedia){setNotice('Screen sharing is not available in this mobile browser.');return;}
  setShareBusy(true);setNotice('');
  try{await room.localParticipant.setScreenShareEnabled(!isScreenShareEnabled,isScreenShareEnabled?undefined:{audio:true});if(!isScreenShareEnabled&&!room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio)?.track){setNotice('Screen shared without sound. Enable audio in the browser sharing dialog if supported.');}else setExpanded(false);}
  catch(err){setNotice(err?.message||'Could not change screen sharing.');}
  finally{setShareBusy(false);}
 }
 const [participants,setParticipants]=useState(1);
 const setExpanded=value=>{if(value===false)onClose?.();};
 const [recordOpen,setRecordOpen]=useState(false);
 const [layoutOpen,setLayoutOpen]=useState(false);
 const [renameOpen,setRenameOpen]=useState(false);
 const [renameValue,setRenameValue]=useState(guestDisplayName||user?.name||'');
 const [renaming,setRenaming]=useState(false);
 // Restore a guest's display name after a replacement LiveKit connection.
 useEffect(()=>{
  if(!user?.isGuest||!guestDisplayName)return;
  const restore=()=>{if(room.localParticipant.name!==guestDisplayName&&typeof room.localParticipant.setName==='function')room.localParticipant.setName(guestDisplayName).catch(()=>{});};
  room.on(RoomEvent.Connected,restore);if(room.state==='connected')restore();
  return()=>room.off(RoomEvent.Connected,restore);
 },[room,user?.isGuest,guestDisplayName]);
 async function renameGuest(event){
  event.preventDefault();
  const name=renameValue.trim();
  if([...name].length<2||[...name].length>80){setNotice('Enter a display name from 2 to 80 characters.');return;}
  if(renaming)return;setRenaming(true);setNotice('');
  try{
    if(typeof room.localParticipant.setName!=='function')throw Error('Renaming is unavailable in this client.');
    await room.localParticipant.setName(name);onGuestNameChange?.(name);setRenameOpen(false);setNotice('Display name updated.');
  }catch(err){setNotice(err.message||'Unable to update display name.');}
  finally{setRenaming(false);}
 }
 useEffect(()=>{if(!expanded)return;const escape=e=>{if(e.key==='Escape')onClose?.();};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[expanded,onClose]);
 const [recording,setRecording]=useState(false);
 const [notice,setNotice]=useState('');
 const [securityOpen,setSecurityOpen]=useState(false);
 const [meetingPassword,setMeetingPassword]=useState('');
 const [passwordBusy,setPasswordBusy]=useState(false);
 async function updateMeetingPassword(password){
  if(passwordBusy)return;
  if(password!==''&&(password.length<6||password.length>128)){setNotice('Use a password of 6–128 characters.');return;}
  setPasswordBusy(true);setNotice('');
  try{
   const response=await fetch('/api/meetings/password',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:roomId,password})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Unable to update meeting security');
   setMeetingPassword('');setNotice(data.passwordProtected?'Meeting password and host approval enabled.':'Password removed. New guests can join without host approval.');
  }catch(error){setNotice(error.message||'Unable to update meeting security');}
  finally{setPasswordBusy(false);}
 }
 const [breakoutOpen,setBreakoutOpen]=useState(false);
 const [breakouts,setBreakouts]=useState([]);
 const [team,setTeam]=useState([]);
 const [roomName,setRoomName]=useState('');
 const [selectedUser,setSelectedUser]=useState('');
 const [currentAssignment,setCurrentAssignment]=useState(0);
 const recordingRef=useRef(null);
 const streamRef=useRef(null);
 useEffect(()=>{
  const update=()=>setParticipants(1+room.remoteParticipants.size);
  update();room.on(RoomEvent.ParticipantConnected,update);room.on(RoomEvent.ParticipantDisconnected,update);
  return ()=>{
   room.off(RoomEvent.ParticipantConnected,update);room.off(RoomEvent.ParticipantDisconnected,update);
   if(recordingRef.current?.state==='recording')recordingRef.current.stop();
   streamRef.current?.getTracks().forEach(t=>t.stop());
  };
 },[room]);
 async function startRecording(){
  try{
   if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder)throw Error('Screen capture and recording are not supported by this browser');
   // The browser prompts for the specific display surface; it cannot silently capture a call.
   const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
   streamRef.current=stream;
   const type=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
   const recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);
   const chunks=[];
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   recorder.onstop=()=>{
    const blob=new Blob(chunks,{type:recorder.mimeType||'video/webm'});
    if(blob.size){const url=URL.createObjectURL(blob);
     const a=document.createElement('a');a.href=url;a.download='NovaNexus-'+roomId+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.webm';a.click();
     setTimeout(()=>URL.revokeObjectURL(url),3000);
    }
    stream.getTracks().forEach(track=>track.stop());
    setRecording(false);setNotice('Local recording saved to your Downloads folder.');
   };
   stream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(recorder.state==='recording')recorder.stop()});
   recorder.start(1000);recordingRef.current=recorder;setRecording(true);
   setNotice('Recording your selected screen/window locally. This is NOT server-side recording.');
  }catch(e){setNotice(e.message||'Recording could not start');}
 }
 function stopRecording(){if(recordingRef.current?.state==='recording')recordingRef.current.stop();}
 async function breakoutRequest(payload){
  const method=payload?'POST':'GET';
  const res=await fetch(method==='GET'?'/api/meetings/breakouts?parent='+encodeURIComponent(roomId):'/api/meetings/breakouts',{
    credentials:'same-origin',method,headers:payload?{'Content-Type':'application/json'}:undefined,
    body:payload?JSON.stringify({...payload,parent:roomId}):undefined
  });
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Breakout update failed');
  return data;
 }
 async function refreshBreakouts(){
  try{
   const data=await breakoutRequest();
   setBreakouts(data.breakouts||[]);
   if(!data.isHost){
    const assigned=(data.breakouts||[]).find(b=>b.assigned)?.id||0;
    setCurrentAssignment(assigned);
    if(assigned!==activeBreakoutId)onSwitchBreakout?.(assigned);
   }
  }catch(e){setNotice(e.message)}
 }
 useEffect(()=>{
  let live=true;
  if(isHost){fetch('/api/users',{credentials:'same-origin'}).then(r=>r.json()).then(d=>{if(live)setTeam(d.users||[])}).catch(()=>{});}
  return()=>{live=false};
 },[isHost]);
 useEffect(()=>{if(user?.isGuest)return;refreshBreakouts();const timer=setInterval(refreshBreakouts,5000);return()=>clearInterval(timer)},[roomId,isHost,activeBreakoutId]);
 async function mutate(payload){
  try{
   await breakoutRequest(payload);setRoomName('');setNotice('Saved breakout room changes.');await refreshBreakouts();
  }catch(e){setNotice(e.message)}
 }
 async function copyLink(){
  try{await navigator.clipboard.writeText(shareUrl||window.location.origin+'/'+roomId);setNotice('Meeting link copied.');}
  catch{setNotice('Copy this meeting link: '+(shareUrl||window.location.origin+'/'+roomId))}
 }

 return expanded?createPortal(<div className="nexus-meeting-settings-overlay text-white text-xs" onClick={()=>setExpanded(false)}>
  {expanded&&<div role="dialog" aria-modal="true" aria-label={translate("Meeting options")} onClick={e=>e.stopPropagation()} dir={locale==='ar'?'rtl':'ltr'} className="nexus-meeting-settings-panel rounded-2xl border border-zinc-600 bg-zinc-900 shadow-2xl">
   <div className="nexus-meeting-settings-header flex items-center justify-between"><h3 className="text-sm font-black text-white">{translate("Meeting options")}</h3><button type="button" aria-label={translate("Close meeting options")} onClick={()=>setExpanded(false)} className="p-2">✕</button></div>
   <div className="nexus-meeting-settings-content"><p className="text-[11px] text-zinc-400">{translate('Meeting {id} · {count} of {max} participants').replace('{id}',roomId).replace('{count}',String(participants)).replace('{max}',String(maxParticipants))}</p>
   <div className="nexus-meeting-settings-grid" aria-label={translate("Mobile meeting actions")}>
    <button type="button" disabled={shareBusy} onClick={toggleShare} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold disabled:opacity-50"><Cast size={17}/>{translate(isScreenShareEnabled?'Stop sharing screen':'Share screen')}</button>
    <button type="button" onClick={()=>mobileAction('hand')} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold"><Hand size={17}/> {translate("Raise or lower hand")}</button>
    <button type="button" onClick={()=>mobileAction('chat')} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold"><MessageCircle size={17}/> {translate("Meeting chat")}</button>
    <button type="button" onClick={()=>mobileAction('people')} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold"><Users size={17}/> <T>Participants</T></button>
   <button onClick={()=>{onOpenSettings?.();setExpanded(false)}} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><Settings size={17}/> {translate("Video & audio settings")}</button>
   <button onClick={()=>{setExpanded(false);window.dispatchEvent(new Event('novanexus:call-health'))}} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><Activity size={17}/> {translate("Call health")}</button>
   </div>
   <button type="button" aria-expanded={layoutOpen} onClick={()=>setLayoutOpen(v=>!v)} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><Grid2X2 size={17}/> {translate("Meeting view")}</button>
   {layoutOpen&&<div className="grid grid-cols-2 gap-2" role="group" aria-label={translate("Meeting layout")}>{[['gallery','Gallery'],['speaker','Speaker']].map(([value,label])=><button type="button" key={value} aria-pressed={meetingView===value} className={'rounded-lg border p-3 text-sm font-semibold '+(meetingView===value?'border-violet-400 bg-violet-900':'border-zinc-600 bg-zinc-800')} onClick={()=>onViewChange?.(value)}>{translate(label)}</button>)}</div>}
   {user?.isGuest&&<><button type="button" aria-expanded={renameOpen} onClick={()=>{setRenameValue(guestDisplayName||room.localParticipant.name||'Guest');setRenameOpen(v=>!v)}} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><Pencil size={17}/> {translate("Change display name")}</button>
   {renameOpen&&<form onSubmit={renameGuest} className="space-y-2 rounded-xl border border-zinc-700 p-3"><label className="block">{translate("Your display name")}<input autoFocus value={renameValue} maxLength={80} onChange={event=>setRenameValue(event.target.value)} className="mt-2 w-full rounded-lg bg-zinc-800 p-2 text-white"/></label><button type="submit" disabled={renaming} className="w-full rounded-lg bg-indigo-600 p-2 font-semibold disabled:opacity-50">{translate(renaming?'Saving…':'Save name')}</button></form>}</>}
   {isHost&&hostSecurity&&<><button type="button" aria-expanded={securityOpen} onClick={()=>setSecurityOpen(v=>!v)} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><ShieldCheck size={17}/> {translate("Meeting security")}</button>
   {securityOpen&&<form className="space-y-3 rounded-xl border border-zinc-700 p-3" onSubmit={event=>{event.preventDefault();void updateMeetingPassword(meetingPassword)}}>
    <p className="text-zinc-300">Set a password to require host approval for new participants. Existing participants stay connected.</p>
    <label className="block font-semibold">{translate("New meeting password")}<input type="password" autoComplete="new-password" minLength={6} maxLength={128} required value={meetingPassword} onChange={event=>setMeetingPassword(event.target.value)} className="mt-2 w-full rounded-lg bg-zinc-800 p-2 text-white" placeholder="6–128 characters"/></label>
    <button type="submit" disabled={passwordBusy||meetingPassword.length<6} className="w-full rounded-lg bg-indigo-600 p-2 font-semibold disabled:opacity-50">{translate("Set password")}</button>
    <button type="button" disabled={passwordBusy} onClick={()=>{if(window.confirm('Remove meeting password and host approval for new participants?'))void updateMeetingPassword('')}} className="w-full rounded-lg border border-zinc-600 p-2 font-semibold disabled:opacity-50">{translate("Remove password")}</button>
   </form>}</>}
   <button onClick={copyLink} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold hover:bg-zinc-700"><Link2 size={17}/> {translate("Copy meeting link")}</button>
   {!user?.isGuest&&<><button type="button" aria-expanded={recordOpen||recording} onClick={()=>setRecordOpen(v=>!v)} className="flex w-full items-center gap-3 rounded-xl bg-zinc-800 p-3 text-left font-semibold"><Disc size={17}/> {translate("Record meeting")}</button>{(recordOpen||recording)&&<div className="rounded-xl border border-zinc-700 p-3">
    <div className="mb-2 flex gap-2 items-center"><Disc size={16} className="text-red-400"/><span className="font-semibold">{translate("Record meeting")}</span></div>
    <p className="mb-3 text-[11px] text-zinc-400">Record a selected window or tab to a local WebM file. All participants should be informed. Audio capture depends on browser permissions. This is not server-side recording.</p>
    {recording?<button className="w-full rounded-xl bg-rose-600 p-3 font-semibold" onClick={stopRecording}>{translate("Stop recording and download")}</button>:<button className="w-full rounded-xl bg-indigo-600 p-3 font-semibold" onClick={startRecording}>{translate("Start screen recording")}</button>}
   </div>}
   <button onClick={()=>setBreakoutOpen(x=>!x)} className="flex w-full items-center justify-between rounded-xl bg-zinc-800 p-3 text-left font-semibold"><span className="flex items-center gap-3"><DoorOpen size={17}/> {translate("Breakout rooms")}</span><span>{breakouts.length}</span></button>
   {breakoutOpen&&<div className="space-y-3 rounded-xl border border-zinc-700 p-3">
    {isHost&&<div className="space-y-2"><label className="block text-xs font-semibold">{translate("New breakout room")}<input className="mt-2 w-full rounded-lg bg-zinc-800 p-2" placeholder={translate("Room name")} value={roomName} maxLength={80} onChange={e=>setRoomName(e.target.value)}/></label><button disabled={!roomName.trim()} className="w-full rounded-lg bg-indigo-600 p-2 disabled:opacity-50" onClick={()=>mutate({action:'create',name:roomName})}>{translate("Create room")}</button></div>}
    {breakouts.map(room=><div key={room.id} className="rounded-xl border border-zinc-700 bg-zinc-800 p-3 space-y-2">
      <div className="flex items-center justify-between gap-3"><span className="font-bold">{room.name}</span>{isHost&&<button className="text-rose-300" title={translate("Delete breakout")} onClick={()=>{if(window.confirm('Delete '+room.name+'?'))mutate({action:'delete',breakoutID:room.id})}}><Trash2 size={15}/></button>}</div>
      {isHost&&<><div className="space-y-1">{(room.members||[]).map(id=>{const member=team.find(u=>u.id===id);return <div className="flex justify-between gap-2 text-[11px]" key={id}><span>{member?.name||'Member '+id}</span><button className="text-rose-300" onClick={()=>mutate({action:'unassign',breakoutID:room.id,userID:id})}>{translate("Remove")}</button></div>})}</div><select value={selectedUser} onChange={e=>setSelectedUser(e.target.value)} className="w-full rounded-lg bg-zinc-700 p-2"><option value="">{translate("Assign member")}</option>{team.filter(t=>t.active!==false&&t.id!==user?.id).map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select><button className="w-full rounded-lg bg-indigo-600 p-2 disabled:opacity-40" disabled={!selectedUser} onClick={()=>mutate({action:'assign',breakoutID:room.id,userID:Number(selectedUser)})}>{translate("Assign to breakout")}</button></>}
      {(isHost||room.assigned)&&<button className="w-full rounded-lg border border-zinc-600 p-2 font-semibold" onClick={()=>onSwitchBreakout?.(room.id)}>{translate("Enter room")}</button>}
    </div>)}
    {activeBreakoutId>0&&<button className="flex w-full gap-2 justify-center rounded-lg bg-zinc-700 p-2" onClick={()=>onSwitchBreakout?.(0)}><ArrowLeft size={14}/> {translate("Return to main meeting")}</button>}
    {!isHost&&breakouts.length===0&&<p className="text-zinc-400">{translate("The host has not created breakout rooms.")}</p>}
   </div>}
   <p className="border-t border-zinc-700 pt-3 text-zinc-400 text-[11px]">{translate("Broadcasting and remote control require separate services.")}</p>
   </>}
   {notice&&<p role="status" className="text-amber-200 break-words">{translate(notice)}</p>}
  </div></div>}

 </div>,document.body):null;
}
