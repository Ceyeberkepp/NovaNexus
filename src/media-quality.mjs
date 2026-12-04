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
