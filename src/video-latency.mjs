// Measure interval averages, not lifetime jitter-buffer averages.
// Missing counters and stream replacement cannot establish congestion.
export function videoLatencyCounters(report){
 const result={};
 report?.forEach?.(s=>{if(s.type==='inbound-rtp'&&(s.kind||s.mediaType)==='video'&&!s.isRemote&&s.id&&Number.isFinite(s.timestamp)&&Number.isFinite(s.jitterBufferDelay)&&Number.isFinite(s.jitterBufferEmittedCount))result[s.id]={t:s.timestamp,delay:s.jitterBufferDelay,count:s.jitterBufferEmittedCount};});
 return result;
}
export function videoLatencyInterval(before,after){
 if(!before||!after)return null;
 const ids=Object.keys(after);
 if(!ids.length||ids.length!==Object.keys(before).length)return null;
 let delay=0,count=0;
 for(const id of ids){const a=before[id],b=after[id];if(!a||b.t<=a.t||b.t-a.t>15000||b.delay<a.delay||b.count<a.count)return null;delay+=b.delay-a.delay;count+=b.count-a.count;}
 return count>0?delay/count*1000:null;
}
// Temporary receive-side ceiling, never below medium, with a mandatory
// recovery trial even on browsers that stop reporting the counters.
export function videoLatencyStep(old,ms,now,cap=2){
 const s=old||{bad:0,until:0,cooldown:0};
 if(s.until>now)return {...s,tier:Math.min(cap,1)};
 if(s.until){return {bad:0,until:0,cooldown:now+60000,tier:cap};}
 const bad=Number.isFinite(ms)&&ms>=250&&now>=s.cooldown&&cap===2?s.bad+1:0;
 return bad>=3?{bad:0,until:now+30000,cooldown:0,tier:1}:{...s,bad,tier:cap};
}

// UI notifications and speaker changes must neither reset nor accelerate the
// five-second evidence cadence. Monotonic time is used only for this gate.
export function videoLatencySampleDue(previous,now){
 return !Number.isFinite(previous)||!Number.isFinite(now)||now<previous||now-previous>=4000;
}
export function activeVideoLatencyTier(state,now,cap=2){return state?.until>now?Math.min(cap,1):cap;}
