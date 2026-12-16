// Shadow policy only: no calls to RTP senders, no live transport mutation.
// One sample per 2–10 seconds, measured by the caller on a single path.
const MIN=150000,MAX=24000000,AUDIO=128000;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function initialBitrateState(target=2500000){
 if(!Number.isFinite(target))throw Error('Invalid initial target');
 return {target:clamp(Math.round(target),MIN,MAX),last:null,path:null,bad:0,good:0,reason:'initial'};
}
export function stepBitrate(previous,sample,{ceiling=MAX}={}){
 if(!Number.isFinite(ceiling)||ceiling<MIN||ceiling>MAX)throw Error('Invalid ceiling');
 const old=previous||initialBitrateState();
 const target=Math.min(old.target,ceiling);
 const hold=(reason)=>({...old,target,bad:0,good:0,reason});
 if(!sample||!Number.isFinite(sample.atMs)||typeof sample.path!=='string'||!sample.path||!Number.isFinite(sample.availableBps)||sample.availableBps<=0||!Number.isFinite(sample.sentBps)||sample.sentBps<0||!Number.isFinite(sample.rttMs)||sample.rttMs<0||!Number.isFinite(sample.loss)||sample.loss<0||sample.loss>1||typeof sample.bandwidthLimited!=='boolean'||typeof sample.cpuLimited!=='boolean'||!Number.isFinite(sample.frames)||sample.frames<=0)return hold('insufficient-evidence');
 const base={...old,target,last:sample.atMs,path:sample.path};
 if(old.last===null||old.path!==sample.path||sample.atMs-old.last<2000||sample.atMs-old.last>10000)return {...base,bad:0,good:0,reason:'new-window'};
 const budget=Math.max(0,Math.floor(sample.availableBps*0.8)-AUDIO);
 const congested=sample.loss>=0.05||sample.rttMs>=400||sample.bandwidthLimited||budget<target*0.85;
 if(congested){
  const bad=old.bad+1;
  if(bad<2)return {...base,bad,good:0,reason:'observing-congestion'};
  return {...base,target:clamp(Math.floor(Math.min(target*0.75,budget)),MIN,ceiling),bad:0,good:0,reason:budget<MIN?'below-video-floor':'reduce'};
 }
 if(sample.cpuLimited)return {...base,bad:0,good:0,reason:'cpu-limited-hold'};
 const healthy=sample.loss<=0.01&&sample.rttMs<=150&&budget>=target*1.35&&sample.sentBps>=target*0.75;
 if(!healthy)return {...base,bad:0,good:0,reason:'hold'};
 const good=old.good+1;
 if(good<5)return {...base,bad:0,good,reason:'observing-recovery'};
 return {...base,target:clamp(Math.floor(Math.min(target*1.1,budget)),MIN,ceiling),bad:0,good:0,reason:'increase'};
}
