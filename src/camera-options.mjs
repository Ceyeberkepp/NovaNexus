import {VideoPreset,supportsDynacast,createLocalVideoTrack,Track} from 'livekit-client';
import {cameraProfile,cameraDegradationPreference,actualCameraProfile,mobileCameraDevice,mobileFallbackLayers} from './media-quality.mjs';

export function cameraOptions(prefs={},preferH264=false){
 const profile=cameraProfile(prefs.callQuality,prefs.callFrameRate);
 const capture={resolution:{width:profile.width,height:profile.height,frameRate:profile.frameRate},...(prefs.callVideoDevice?{deviceId:prefs.callVideoDevice}:{})};
 const publish={simulcast:!singleStreamCamera(prefs),degradationPreference:cameraDegradationPreference(prefs.callVideoPriority),...(preferH264?{videoCodec:'h264'}:{}),videoEncoding:{maxBitrate:profile.maxBitrate,maxFramerate:profile.frameRate},videoSimulcastLayers:profile.layers.map(args=>new VideoPreset(...args))};
 return {capture,publish,dynacast:typeof supportsDynacast==='function'&&supportsDynacast()};
}
export function preferHardwareH264(navigatorLike=globalThis.navigator){
 const apple=/iPhone|iPad|iPod/i.test(navigatorLike?.userAgent||'')||(navigatorLike?.platform==='MacIntel'&&navigatorLike?.maxTouchPoints>1);
 const supported=typeof RTCRtpSender!=='undefined'&&RTCRtpSender.getCapabilities?.('video')?.codecs?.some(c=>c.mimeType.toLowerCase()==='video/h264');
 // H.264 is also supported by many desktop hardware encoders. Capability
 // advertisement is not proof of hardware acceleration; inspect RTC stats.
 return !!supported;
}

export function singleStreamCamera(prefs={},mobile=isMobileCamera()){
 return prefs.callSingleStream===true||(prefs.callSingleStream!==false&&mobile);
}

export function isMobileCamera(n=globalThis.navigator){
 return mobileCameraDevice(n);
}
export function actualPublishOptions(prefs,track){
 const requested=cameraOptions(prefs,preferHardwareH264());
 const profile=actualCameraProfile(prefs.callQuality,track.mediaStreamTrack?.getSettings?.()||{},isMobileCamera(),prefs.callFrameRate);
 const native=track.mediaStreamTrack;
 if(native&&'contentHint' in native)try{native.contentHint=prefs.callVideoPriority==='detail'?'detail':prefs.callVideoPriority==='motion'?'motion':'';}catch{}
 return {...requested.publish,videoEncoding:{maxBitrate:profile.maxBitrate,maxFramerate:profile.frameRate},videoSimulcastLayers:(singleStreamCamera(prefs)?[]:isMobileCamera()?mobileFallbackLayers(cameraProfile(profile.quality).layers.filter(layer=>layer[1]<Math.min(profile.width,profile.height)*.85)):profile.layers.slice(-1)).map(args=>new VideoPreset(...args)),source:Track.Source.Camera};
}
const pending=new WeakSet();
export function cameraOperationPending(local){return !!local&&pending.has(local);}
export async function runCameraOperation(local,operation){
 if(pending.has(local))throw Error('Camera is already changing. Please wait.');
 pending.add(local);
 try{return await operation();}finally{pending.delete(local);}
}
// Open exactly one camera, determine its real capture mode, then publish.
// A failed or canceled call always releases the physical camera.
export async function startCamera(room,prefs,isCurrent=()=>true){
 const local=room.localParticipant;
 return runCameraOperation(local,async()=>{
  if(room.state!=='connected'||!isCurrent())return;
  const existing=local.getTrackPublication(Track.Source.Camera);
  if(existing?.track&&!existing.isMuted)return;
  if(existing?.track)await local.unpublishTrack(existing.track,true);
  const track=await createLocalVideoTrack(cameraOptions(prefs,preferHardwareH264()).capture);
  try{
   if(room.state!=='connected'||!isCurrent()){track.stop();return;}
   await local.publishTrack(track,actualPublishOptions(prefs,track));
   if(!isCurrent()||room.state==='disconnected'){
    try{await local.unpublishTrack(track,true);}finally{track.stop();}
   }
  }catch(error){track.stop();throw error;}
 });
}
export async function stopCamera(room){
 const local=room.localParticipant;
 return runCameraOperation(local,async()=>{
  const pub=local.getTrackPublication(Track.Source.Camera);
  if(pub?.track)await local.unpublishTrack(pub.track,true);
 });
}
