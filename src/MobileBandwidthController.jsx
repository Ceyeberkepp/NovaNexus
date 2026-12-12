import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {cameraOperationPending,runCameraOperation,singleStreamCamera,isMobileCamera} from './camera-options.mjs';
import {cameraProfile} from './media-quality.mjs';
import {bandwidthStep,uplinkSample,captureTier,contiguousFeedback} from './mobile-bandwidth.mjs';

// Apply capture constraints in place, never republish or reconnect the room.
// Only Auto quality, mobile single-stream cameras participate.
export default function MobileBandwidthController({prefs}){
 const room=useRoomContext();
 useEffect(()=>{
  if(!isMobileCamera()||!singleStreamCamera(prefs)||(prefs.callQuality||'auto')!=='auto')return;
  let dead=false,busy=false,state=null,previousTrack=null,lastChange=0,route=null,lastSample=0,epoch=0;
  const desired=cameraProfile('auto',prefs.callFrameRate);
  const reset=()=>{state=null;route=null;lastSample=0;epoch++;};
  const eligible=()=>!dead&&document.visibilityState==='visible'&&room.state==='connected'&&room.remoteParticipants.size>0&&!cameraOperationPending(room.localParticipant);
  async function sample(){
   if(!eligible()){reset();return;}
   if(busy)return;
   const publication=room.localParticipant.getTrackPublication(Track.Source.Camera),track=publication?.track,native=track?.mediaStreamTrack;
   if(!native||publication.isMuted||track.isMuted||!native.enabled||native.readyState!=='live'||typeof native.applyConstraints!=='function'){reset();previousTrack=null;return;}
   if(previousTrack!==native){previousTrack=native;reset();lastChange=0;}
   const sampleEpoch=epoch;
   busy=true;
   try{
    const report=await track.getRTCStatsReport?.();
    if(sampleEpoch!==epoch||!eligible()||publication.isMuted||track.isMuted||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track){reset();return;}
    const initialHeight=captureTier(native.getSettings(),desired.height);
    if(initialHeight===null){reset();return;}
    const feedback=uplinkSample(report);
    const now=performance.now();
    if(!contiguousFeedback(route,lastSample,feedback,now))state=null;
    route=feedback?.route||null;lastSample=now;
    if(!route)return;
    const old=state?.height===initialHeight?state:{height:initialHeight,bad:0,good:0};
    const next=bandwidthStep(old,feedback,desired.height);
    if(next.height===old.height){state=next;return;}
    if(Date.now()-lastChange<45000)return;
    if(cameraOperationPending(room.localParticipant))return;
    const settings=native.getSettings(),portrait=(settings.height||0)>(settings.width||0),long=Math.round(next.height*16/9);
    await runCameraOperation(room.localParticipant,async()=>{
     if(sampleEpoch!==epoch||dead||document.visibilityState!=='visible'||room.state!=='connected'||!room.remoteParticipants.size||publication.isMuted||track.isMuted||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track)throw Error('Camera changed');
     await native.applyConstraints({...native.getConstraints(),width:{ideal:portrait?next.height:long},height:{ideal:portrait?long:next.height},frameRate:{ideal:next.height<desired.height?Math.min(30,desired.frameRate):desired.frameRate}});
    });
    const actual=captureTier(native.getSettings(),desired.height);
    state=sampleEpoch!==epoch||actual===null?null:{height:actual,bad:0,good:0};lastChange=Date.now();
   }catch{state=null;lastChange=Date.now();}finally{busy=false;}
  }
  const timer=setInterval(sample,5000);
  document.addEventListener('visibilitychange',reset);
  return()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',reset);};
 },[room,prefs.callQuality,prefs.callSingleStream,prefs.callFrameRate,prefs.callVideoDevice]);
 return null;
}
