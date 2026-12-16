// Experimental scheduler policy. Timestamps must already share a media timeline.
// Does not change playback clocks, decode frames, or touch the live meeting.
export function createAvSync({earlyMs=25,lateMs=80,maxAudioAgeMs=250}={}){
 if(![earlyMs,lateMs,maxAudioAgeMs].every(Number.isFinite)||earlyMs<0||earlyMs>100||lateMs<earlyMs||lateMs>500||maxAudioAgeMs<20||maxAudioAgeMs>1000)throw Error('Invalid sync policy');
 let anchor=null,lastNow=-Infinity,lastPresented=null;
 const stats={presented:0,held:0,dropped:0,unavailable:0};
 function checkClock(now){
  if(!Number.isFinite(now)||now<lastNow)throw Error('Non-monotonic clock');
  lastNow=now;
 }
 function updateAudio({mediaMs,nowMs,playing=true,rate=1}){
  checkClock(nowMs);
  if(!Number.isFinite(mediaMs)||mediaMs<0||typeof playing!=='boolean'||!Number.isFinite(rate)||rate<0.95||rate>1.05){anchor=null;return false;}
  // Explicit seek/discontinuity must be reset by the caller; fail closed otherwise.
  if(anchor&&mediaMs<anchor.mediaMs){anchor=null;lastPresented=null;return false;}
  anchor={mediaMs,nowMs,playing,rate};return true;
 }
 function decideVideo({mediaMs,nowMs}){
  checkClock(nowMs);
  if(!Number.isFinite(mediaMs)||mediaMs<0)throw Error('Invalid video timestamp');
  if(!anchor||!anchor.playing||nowMs-anchor.nowMs>maxAudioAgeMs){stats.unavailable++;return {action:'hold',reason:'audio-clock-unavailable'};}
  if(lastPresented!==null&&mediaMs<=lastPresented){stats.dropped++;return {action:'drop',reason:'non-increasing-video'};}
  const audioMs=anchor.mediaMs+(nowMs-anchor.nowMs)*anchor.rate;
  const skewMs=mediaMs-audioMs;
  if(skewMs>earlyMs){stats.held++;return {action:'hold',reason:'video-ahead',skewMs,recheckAfterMs:Math.min(50,Math.max(1,(skewMs-earlyMs)/anchor.rate))};}
  if(skewMs<-lateMs){stats.dropped++;return {action:'drop',reason:'video-behind',skewMs};}
  // Caller must commit only after successful display, not after a prediction.
  return {action:'present',skewMs};
 }
 function commitVideo(mediaMs){
  if(!Number.isFinite(mediaMs)||mediaMs<0||(lastPresented!==null&&mediaMs<=lastPresented))return false;
  lastPresented=mediaMs;stats.presented++;return true;
 }
 function reset(){anchor=null;lastPresented=null;lastNow=-Infinity;for(const k of Object.keys(stats))stats[k]=0;}
 return {updateAudio,decideVideo,commitVideo,reset,report:()=>({...stats,audioClockReady:!!anchor,lastPresented})};
}
