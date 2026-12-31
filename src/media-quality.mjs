// Pure quality controller: no transport mutations or identifying telemetry.
// Samples must refer to the same RTP stream and use monotonic RTC timestamps.
export function mediaInterval(previous,current) {
 if (!previous || !current || previous.id!==current.id) return null;
 const seconds=(current.timestamp-previous.timestamp)/1000;
 if (!Number.isFinite(seconds)||seconds<=0||seconds>30) return null;
 const delta=key=>{
  const a=previous[key],b=current[key];
  return Number.isFinite(a)&&Number.isFinite(b)&&b>=a?b-a:null;
 };
 const bytes=delta('bytes'),received=delta('packetsReceived'),lost=delta('packetsLost');
 const total=received!==null&&lost!==null?received+lost:0;
 return {bitrate:bytes===null?null:8*bytes/seconds,
  loss:total>0?lost/total:null,
  rtt:Number.isFinite(current.rtt)&&current.rtt>=0?current.rtt:null,
  jitter:Number.isFinite(current.jitter)&&current.jitter>=0?current.jitter:null,
  limitation:current.limitation==='cpu'?'cpu':current.limitation==='bandwidth'?'bandwidth':null};
}
// Advisory only until integrated with a capability-aware subscription controller.
// Never interpret missing measurements as a healthy network.
export function advanceQuality(previous,sample) {
 const state=previous||{tier:'normal',bad:0,good:0};
 if (!sample) return {...state,bad:0,good:0,reason:'unknown'};
 const bad=sample.loss!==null&&sample.loss>=0.05||sample.rtt!==null&&sample.rtt>=0.4||sample.jitter!==null&&sample.jitter>=0.06||!!sample.limitation;
 const good=sample.loss!==null&&sample.loss<0.01&&sample.rtt!==null&&sample.rtt<0.15&&sample.jitter!==null&&sample.jitter<0.03&&!sample.limitation;
 const badCount=bad?state.bad+1:0,goodCount=good?state.good+1:0;
 const tier=badCount>=3?'constrained':goodCount>=6?'normal':state.tier;
 return {tier,bad:badCount,good:goodCount,reason:sample.limitation||(bad?'network':good?'healthy':'unknown')};
}


// A ceiling, not a guaranteed bitrate: WebRTC congestion control still owns
// the actual encoder rate. Keep congestion control enabled and allow more headroom for movement.
export function cameraPublishBitrate(preference) {
 return ({'360p':600000,'720p':3500000,'1080p':6000000,'1440p':10000000,'2160p':18000000,auto:6000000})[preference]??2200000;
}

// Compare only matching RTP stream IDs; stream replacement or counter reset
// must not be mistaken for a frozen camera.
export function receiverCounters(report) {
 const streams={};
 report?.forEach?.(s=>{
  if(s.type!=='inbound-rtp'||(s.kind||s.mediaType)!=='video'||s.isRemote||!s.id)return;
  if(!Number.isFinite(s.packetsReceived)||!Number.isFinite(s.framesDecoded))return;
  streams[s.id]={packets:s.packetsReceived,lost:Number.isFinite(s.packetsLost)?Math.max(0,s.packetsLost):null,frames:s.framesDecoded,jitter:Number.isFinite(s.jitter)?s.jitter:null};
 });
 return streams;
}
export function receiverInterval(previous,current){
 if(!previous||!current)return null;
 let packets=0,lost=0,frames=0,valid=0,lossKnown=true,jitter=null;
 const ids=Object.keys(current);
 if(!ids.length||ids.length!==Object.keys(previous).length||ids.some(id=>!previous[id]))return null;
 for(const id of ids){
  const a=previous[id],b=current[id];
  if(b.packets<a.packets||b.frames<a.frames)return null;
  packets+=b.packets-a.packets;frames+=b.frames-a.frames;valid++;
  if(a.lost===null||b.lost===null||b.lost<a.lost)lossKnown=false;else lost+=b.lost-a.lost;
  if(b.jitter!==null)jitter=Math.max(jitter??0,b.jitter);
 }
 if(!valid)return null;
 return {packets,frames,loss:lossKnown&&packets+lost>0?lost/(packets+lost):null,jitter};
}
// Layer levels: 0 low, 1 medium, 2 high. Downshift quickly, upgrade only
// after sustained healthy delivery. Never interpret missing stats as healthy.
export function receiverQualityStep(state,sample,cap=2){
 const old=state||{tier:cap,bad:0,good:0};
 const tier=Math.min(old.tier,cap);
 if(tier!==old.tier||!sample)return {tier,bad:0,good:0};
 const bad=sample.frames===0||(sample.loss!==null&&sample.loss>=.05)||(sample.jitter!==null&&sample.jitter>=.08);
 const good=sample.frames>0&&sample.packets>0&&sample.loss!==null&&sample.loss<.02&&(sample.jitter===null||sample.jitter<.04);
 const badCount=bad?old.bad+1:0,goodCount=good?old.good+1:0;
 const next=badCount>=2?Math.max(0,tier-1):goodCount>=(tier===0?3:5)?Math.min(cap,tier+1):tier;
 return next!==tier?{tier:next,bad:0,good:0}:{tier,bad:Math.min(badCount,2),good:Math.min(goodCount,5)};
}


// The preferred capture is also used when a camera is enabled after joining.
// Extra layers are strictly below the primary resolution, from low to high.
export function mobileCameraDevice(n=globalThis.navigator){return /Android|iPhone|iPad|iPod/i.test(n?.userAgent||'')||(n?.platform==='MacIntel'&&n?.maxTouchPoints>1);}
export function androidCameraDevice(n=globalThis.navigator){return /Android/i.test(n?.userAgent||'');}
export function cameraSelection(prefs={},n=globalThis.navigator){
 const selected=prefs.callVideoDevice;
 if(typeof selected==='string'&&selected&&selected!=='default')return {deviceId:selected};
 // An empty constraint prevents the SDK adding a competing system-default
 // deviceId. Facing mode stays a preference so rear-only devices still work.
 return androidCameraDevice(n)?{deviceId:{},facingMode:'user'}:{};
}
export function cameraPreviewConstraints(prefs={},n=globalThis.navigator){
 const profile=cameraProfile(prefs.callQuality,prefs.callFrameRate);
 const selection=cameraSelection(prefs,n);
 return {width:{ideal:profile.width},height:{ideal:profile.height},frameRate:{ideal:profile.frameRate},...(typeof selection.deviceId==='string'?{deviceId:{ideal:selection.deviceId}}:selection.facingMode?{facingMode:{ideal:selection.facingMode}}:{})};
}
// Old false defaults cannot be distinguished from deliberate choices.
export function migrateCameraMode(saved={},mobile=mobileCameraDevice()){
 const next={...saved};
 if(mobile&&next.callCameraModeVersion!==1&&next.callSingleStream===false)next.callSingleStream=null;
 return {...next,callCameraModeVersion:1};
}
export function mobileFallbackLayers(layers){return layers.length?[layers[0].map((v,i)=>i===2?Math.min(v,600000):i===3?Math.min(v,20):v)]:[];}
export function cameraFrameRate(preference){return String(preference)==='60'?60:30;}
export function cameraProfile(preference='auto',fpsPreference='auto'){
 const profiles={
  '360p':{width:640,height:360,layers:[[320,180,180000,15]]},
  '720p':{width:1280,height:720,layers:[[320,180,180000,15],[640,360,600000,24]]},
  '1080p':{width:1920,height:1080,layers:[[640,360,600000,24],[1280,720,3500000,30]]},
  '1440p':{width:2560,height:1440,layers:[[640,360,600000,24],[1280,720,3500000,30]]},
  '2160p':{width:3840,height:2160,layers:[[640,360,600000,24],[1920,1080,6000000,30]]}
 };
 const quality=preference==='auto'?'1080p':Object.hasOwn(profiles,preference)?preference:'1080p';
 const frameRate=cameraFrameRate(fpsPreference);
 return {...profiles[quality],quality,maxBitrate:Math.round(cameraPublishBitrate(quality)*(frameRate===60?1.5:1)),frameRate};
}
// The SFU performs congestion adaptation; this desired ceiling must not be
// lowered permanently by incomplete (especially Safari) receiver statistics.
export function desiredReceiveTier(remoteCount,featured=false){return featured||remoteCount<=3?2:1;}

// Avoid the SDK's default resolution-first sacrifice for camera motion.
export function cameraDegradationPreference(priority){
 return priority==='detail'?'maintain-resolution':priority==='motion'?'maintain-framerate':'balanced';
}



// Match bitrate and layer count to the camera's *actual* captured short edge.
// Requested 4K may resolve to 720p; do not encode duplicate 720p layers or
// spend an 18 Mbps budget on a source that cannot provide 4K detail.
export function actualCameraProfile(preference,settings={},mobile=false,fpsPreference='auto'){
 const requested=cameraProfile(preference,fpsPreference);
 const short=Math.min(settings.width||0,settings.height||0);
 const sizes=[360,720,1080,1440,2160];
 const actual=short>0?sizes.find(h=>short<=h*1.05)||2160:requested.height;
 const ceiling=Math.min(requested.height,actual);
 const base=cameraProfile(ceiling+'p');
 const edge=short>0?Math.min(short,requested.height):requested.height;
 const layers=base.layers.filter(layer=>layer[1]<edge*.85);
 // Two encodes rather than three on mobile (especially H264 Safari). Use
 // the best intermediate layer for graceful recovery rather than a tiny one.
 const selected=mobile?layers.slice(-1):layers;
 const fps=Number.isFinite(settings.frameRate)&&settings.frameRate>0?Math.min(requested.frameRate,settings.frameRate):30;
 return {...base,maxBitrate:Math.round(base.maxBitrate*(fps>30?1.5:1)),width:settings.width||base.width,height:settings.height||base.height,frameRate:fps,layers:selected};
}
