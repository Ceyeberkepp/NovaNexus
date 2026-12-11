import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {cameraOperationPending,runCameraOperation,singleStreamCamera,isMobileCamera} from './camera-options.mjs';
import {cameraProfile} from './media-quality.mjs';
import {bandwidthStep,uplinkSample,captureTier} from './mobile-bandwidth.mjs';

// Apply capture constraints in place, never republish or reconnect the room.
// Only Auto quality, mobile single-stream cameras participate.
export default function MobileBandwidthController({prefs}){
 const room=useRoomContext();
 useEffect(()=>{
  if(!isMobileCamera()||!singleStreamCamera(prefs)||(prefs.callQuality||'auto')!=='auto')return;
  let dead=false,busy=false,state=null,previousTrack=null,lastChange=0,route=null;
  const desired=cameraProfile('auto',prefs.callFrameRate);
  async function sample(){
   if(dead||busy)return;
   // Interrupted sampling is not sustained evidence of recovery or congestion.
   if(document.visibilityState!=='visible'||room.state!=='connected'||!room.remoteParticipants.size||cameraOperationPending(room.localParticipant)){reset();route=null;return;}
   const publication=room.localParticipant.getTrackPublication(Track.Source.Camera),track=publication?.track,native=track?.mediaStreamTrack;
   if(!native||publication.isMuted||track.isMuted||!native.enabled||native.readyState!=='live'||typeof native.applyConstraints!=='function'){state=null;previousTrack=null;return;}
   if(previousTrack!==native){previousTrack=native;state=null;lastChange=0;route=null;}
   busy=true;
   try{
    const report=await track.getRTCStatsReport?.();
    if(dead||room.state!=='connected'||publication.isMuted||track.isMuted||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track)return;
    const initialHeight=captureTier(native.getSettings(),desired.height);
    if(initialHeight===null)return;
    const feedback=uplinkSample(report);
    if(!feedback?.route){reset();route=null;return;}
    if(route!==feedback.route){route=feedback.route;state=null;}
    const old=state?.height===initialHeight?state:{height:initialHeight,bad:0,good:0};
    const next=bandwidthStep(old,feedback,desired.height);
    if(next.height===old.height){state=next;return;}
    if(Date.now()-lastChange<45000)return;
    if(cameraOperationPending(room.localParticipant))return;
    const settings=native.getSettings(),portrait=(settings.height||0)>(settings.width||0),long=Math.round(next.height*16/9);
    await runCameraOperation(room.localParticipant,async()=>{
     if(dead||room.state!=='connected'||publication.isMuted||track.isMuted||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track)throw Error('Camera changed');
     await native.applyConstraints({...native.getConstraints(),width:{ideal:portrait?next.height:long},height:{ideal:portrait?long:next.height},frameRate:{ideal:next.height<desired.height?Math.min(30,desired.frameRate):desired.frameRate}});
    });
    const actual=captureTier(native.getSettings(),desired.height);
    state=actual===null?null:{height:actual,bad:0,good:0};lastChange=Date.now();
   }catch{state=null;lastChange=Date.now();}finally{busy=false;}
  }
  const timer=setInterval(sample,5000);
  const reset=()=>{if(state)state={...state,bad:0,good:0};};
  document.addEventListener('visibilitychange',reset);
  return()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',reset);};
 },[room,prefs.callQuality,prefs.callSingleStream,prefs.callFrameRate,prefs.callVideoDevice]);
 return null;
}
