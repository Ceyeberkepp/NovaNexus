import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {cameraOperationPending,runCameraOperation,singleStreamCamera,isMobileCamera} from './camera-options.mjs';
import {captureReliefStep,uplinkSample,captureTier} from './mobile-bandwidth.mjs';

// Keep native congestion control in charge of network-limited output. Only
// sustained CPU limitation may temporarily reduce physical capture workload.
export default function MobileBandwidthController({prefs}){
 const room=useRoomContext();
 useEffect(()=>{
  if(!isMobileCamera()||!singleStreamCamera(prefs)||(prefs.callQuality||'auto')!=='auto')return;
  let dead=false,busy=false,state=null,nativeRef=null,original=null,route=null;
  async function sample(){
   if(dead||busy||document.visibilityState!=='visible'||room.state!=='connected'||!room.remoteParticipants.size||cameraOperationPending(room.localParticipant))return;
   const publication=room.localParticipant.getTrackPublication(Track.Source.Camera),track=publication?.track,native=track?.mediaStreamTrack;
   if(!native||publication.isMuted||track.isMuted||!native.enabled||native.readyState!=='live'||typeof native.applyConstraints!=='function')return;
   if(nativeRef!==native){nativeRef=native;original=null;state=null;route=null;}
   busy=true;
   const current=()=>!dead&&room.state==='connected'&&!publication.isMuted&&!track.isMuted&&room.localParticipant.getTrackPublication(Track.Source.Camera)?.track===track&&track.mediaStreamTrack===native;
   try{
    const feedback=uplinkSample(await track.getRTCStatsReport?.());
    if(!current())return;
    if(feedback?.route&&feedback.route!==route){route=feedback.route;if(!original)state=null;}
    const next=captureReliefStep(state,feedback,Date.now());
    if(!next.action){state=next.state;return;}
    if(cameraOperationPending(room.localParticipant))return;
    if(next.action==='restore'){
     if(original){await runCameraOperation(room.localParticipant,async()=>{if(!current())throw Error('Camera changed');await native.applyConstraints(original);});original=null;}
     state=next.state;return;
    }
    const settings=native.getSettings(),tier=captureTier(settings);
    if(!tier||tier<=720){state={bad:0,until:0,cooldown:Date.now()+90000};return;}
    const constraints=native.getConstraints(),portrait=settings.height>settings.width;
    await runCameraOperation(room.localParticipant,async()=>{
     if(!current())throw Error('Camera changed');
     await native.applyConstraints({...constraints,width:{ideal:portrait?720:1280},height:{ideal:portrait?1280:720},frameRate:{ideal:Math.min(30,settings.frameRate||30)}});
    });
    original=constraints;state=next.state;
   }catch{if(!original)state={bad:0,until:0,cooldown:Date.now()+90000};}finally{busy=false;}
  }
  const timer=setInterval(sample,5000);
  document.addEventListener('visibilitychange',sample);
  return()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',sample);};
 },[room,prefs.callQuality,prefs.callSingleStream,prefs.callFrameRate,prefs.callVideoDevice]);
 return null;
}
