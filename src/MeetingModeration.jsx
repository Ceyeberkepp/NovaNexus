import React,{useEffect,useRef,useState} from 'react';
import {RoomEvent} from 'livekit-client';

export default function MeetingModeration({participant,roomId,breakoutId,raised}){
 const [pending,setPending]=useState(false),[notice,setNotice]=useState('');
 const busy=useRef(false);
 async function act(action){
  if(busy.current)return;
  busy.current=true;setPending(true);setNotice('');
  try{
   const res=await fetch('/api/meetings/moderation',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:String(roomId),breakoutId:breakoutId||0,identity:participant.identity,action})});
   if(!res.ok)throw new Error('Action failed. Try again.');
   setNotice(action==='request-unmute'?'Unmute requested':action==='mute'?'Mute completed':'Hand lowered');
  }catch{setNotice('Action failed. Try again.');}
  finally{busy.current=false;setPending(false);}
 }
 return <div style={{display:'flex',flexWrap:'wrap',gap:4,marginLeft:'auto',maxWidth:'100%'}} role="group" aria-label={'Moderate '+(participant.name||'participant')}>
  {raised&&<button type="button" disabled={pending} onClick={()=>act('lower-hand')}>Lower hand</button>}
  <button type="button" disabled={pending} onClick={()=>act('mute')}>Mute</button>
  <button type="button" disabled={pending} onClick={()=>act('request-unmute')}>Ask to unmute</button>
  {notice&&<small role="status" style={{width:'100%'}}>{notice}</small>}
 </div>;
}

export function UnmuteRequestNotice({room}){
 const [requested,setRequested]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  setRequested(false);setError('');
  const receive=(payload,participant,_kind,topic)=>{
   // Server-origin packets have no participant. Never react to peer messages.
   if(participant||topic!=='nexus.moderation.unmute'||new TextDecoder().decode(payload)!=='request-unmute')return;
   if(!room.localParticipant.isMicrophoneEnabled){setRequested(true);setError('');}
  };
  room.on(RoomEvent.DataReceived,receive);
  return()=>room.off(RoomEvent.DataReceived,receive);
 },[room]);
 if(!requested)return null;
 return <div className="nexus-media-warning" style={{pointerEvents:'auto'}} role="status">
  The host has asked you to unmute. {error&&<span>{error} </span>}
  <button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await room.localParticipant.setMicrophoneEnabled(true);setRequested(false);}catch{setError('Could not enable microphone.');}finally{setBusy(false);}}}>Unmute microphone</button>
  <button type="button" disabled={busy} onClick={()=>setRequested(false)}>Stay muted</button>
 </div>;
}
