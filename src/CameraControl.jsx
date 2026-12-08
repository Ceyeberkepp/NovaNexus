import React,{useEffect,useRef,useState} from 'react';
import {useRoomContext,useLocalParticipant} from '@livekit/components-react';
import {RoomEvent} from 'livekit-client';
import {Video,VideoOff} from 'lucide-react';
import {startCamera,stopCamera,cameraOperationPending} from './camera-options.mjs';

// Initial capture is explicitly deferred until the room connects. Joining
// without camera (including guests) never opens a capture device.
export default function CameraControl({prefs,initialEnabled=false}){
 const room=useRoomContext();
 const {isCameraEnabled}=useLocalParticipant();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[connected,setConnected]=useState(room.state==='connected');
 const mounted=useRef(false),initial=useRef(false),prefsRef=useRef(prefs),running=useRef(false);
 prefsRef.current=prefs;
 async function change(enabled){
  if(running.current||room.state!=='connected'||cameraOperationPending(room.localParticipant))return;
  running.current=true;setBusy(true);setError('');
  try{
   if(enabled)await startCamera(room,prefsRef.current,()=>mounted.current);
   else await stopCamera(room);
  }catch(err){if(mounted.current)setError(err?.message||'Camera could not be changed.');}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{
  mounted.current=true;
  const update=()=>{
   const ready=room.state==='connected';
   setConnected(ready);
   if(ready&&!initial.current){initial.current=true;if(initialEnabled)void change(true);}
  };
  const events=[RoomEvent.Connected,RoomEvent.Reconnected,RoomEvent.ConnectionStateChanged];
  events.forEach(event=>room.on(event,update));update();
  return()=>{mounted.current=false;events.forEach(event=>room.off(event,update));};
 },[room,initialEnabled]);
 const label=isCameraEnabled?'Turn camera off':'Turn camera on';
 return <>
  <button type="button" title={label} aria-label={label} aria-pressed={isCameraEnabled} data-lk-source="camera" data-lk-enabled={isCameraEnabled} disabled={busy||!connected} className="nexus-meeting-control lk-button" onClick={()=>change(!isCameraEnabled)}>{isCameraEnabled?<Video size={19}/>:<VideoOff size={19}/>}</button>
  {error&&<span role="alert" className="nexus-camera-error">{error}</span>}
 </>;
}
