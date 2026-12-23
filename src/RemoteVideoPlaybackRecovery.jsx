import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';

// Only recover the HTML video playback surface. Never restart ICE, replace
// subscriptions, reset the decoder, or touch audio during a working call.
export default function RemoteVideoPlaybackRecovery({stageRef}){
 const room=useRoomContext();
 useEffect(()=>{
  let alive=true;
  const attempts=new WeakMap();
  const retry=()=>{
   if(!alive||room.state!=='connected'||document.visibilityState!=='visible')return;
   const now=Date.now();
   for(const video of stageRef.current?.querySelectorAll('[data-remote-camera="true"] video')||[]){
    const stream=video.srcObject;
    if(!stream?.getVideoTracks?.().some(t=>t.readyState==='live'&&t.enabled&&!t.muted)||video.ended||!video.paused)continue;
    if(now-(attempts.get(video)||0)<15000)continue;
    attempts.set(video,now);
    try{Promise.resolve(video.play()).catch(()=>{});}catch{}
   }
  };
  const timer=setInterval(retry,3000);
  document.addEventListener('visibilitychange',retry);
  window.addEventListener('pageshow',retry);
  return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',retry);window.removeEventListener('pageshow',retry);};
 },[room,stageRef]);
 return null;
}
