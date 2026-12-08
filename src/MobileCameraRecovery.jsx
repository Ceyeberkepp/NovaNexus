import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {cameraOperationPending,runCameraOperation} from './camera-options.mjs';

// Recover a stalled local camera without replacing the room or touching ICE.
export default function MobileCameraRecovery(){
 const room=useRoomContext();
 useEffect(()=>{
  let disposed=false,busy=false,lastTrack=null,lastFrames=null,stalls=0,lastRecovery=0;
  const reset=()=>{lastTrack=null;lastFrames=null;stalls=0;};
  async function sample(){
   if(disposed||busy||cameraOperationPending(room.localParticipant))return;
   if(document.visibilityState!=='visible'||room.state!=='connected'){reset();return;}
   const publication=room.localParticipant.getTrackPublication(Track.Source.Camera);
   const track=publication?.track;
   if(!track||publication.isMuted||track.isMuted||!track.mediaStreamTrack?.enabled||room.remoteParticipants.size===0){reset();return;}
   busy=true;
   try{
    const report=await track.getRTCStatsReport?.();
    if(disposed||!report)return;
    const streams={};let bandwidthLimited=false;
    report.forEach(s=>{if(s.type==='outbound-rtp'&&(s.kind==='video'||s.mediaType==='video')&&Number.isFinite(s.framesEncoded)&&s.active!==false){streams[s.id]=s.framesEncoded;if(s.qualityLimitationReason==='bandwidth')bandwidthLimited=true;}});
    const ids=Object.keys(streams);
    if(!ids.length||bandwidthLimited){reset();return;}
    if(lastTrack!==track||lastFrames===null||ids.length!==Object.keys(lastFrames).length||ids.some(id=>lastFrames[id]===undefined||streams[id]<lastFrames[id])){lastTrack=track;lastFrames=streams;stalls=0;return;}
    stalls=ids.every(id=>streams[id]===lastFrames[id])?stalls+1:0;
    lastFrames=streams;
    if(stalls<3||Date.now()-lastRecovery<120000)return;
    if(disposed||document.visibilityState!=='visible'||room.state!=='connected'||publication.isMuted||track.isMuted||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track)return;
    lastRecovery=Date.now();reset();
    // Restart only the camera track; preserve the user's existing constraints.
    if(typeof track.restartTrack==='function')await runCameraOperation(room.localParticipant,()=>track.restartTrack());
   }catch{reset();}finally{busy=false;}
  }
  const timer=setInterval(sample,5000);
  document.addEventListener('visibilitychange',reset);
  return ()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',reset);};
 },[room]);
 return null;
}
