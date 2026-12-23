// Read-only speech measurements, independent of the camera and transport policy.
// Missing, reset or insufficient counters are unknown (never healthy by default).
const finite=n=>Number.isFinite(n)&&n>=0;
const delta=(a,b,k)=>finite(a[k])&&finite(b[k])&&b[k]>=a[k]?b[k]-a[k]:null;
export function speechCounters(report){
 const rows=new Map();
 report?.forEach?.(s=>{
  if(s.type!=='inbound-rtp'||(s.kind||s.mediaType)!=='audio'||!s.id||!finite(s.timestamp))return;
  rows.set(s.id,{t:s.timestamp,received:s.packetsReceived,lost:s.packetsLost,concealed:s.concealedSamples,total:s.totalSamplesReceived,jitter:s.jitter});
 });
 return rows;
}
export function speechInterval(before,after){
 const samples=[];
 for(const [id,b] of after){
  const a=before?.get(id);
  if(!a||b.t-a.t<1000||b.t-a.t>12000)continue;
  const received=delta(a,b,'received'),lost=delta(a,b,'lost');
  const concealed=delta(a,b,'concealed'),total=delta(a,b,'total');
  const loss=received!==null&&lost!==null&&received+lost>=20?lost/(received+lost):null;
  const concealment=concealed!==null&&total!==null&&total>=8000&&concealed<=total?concealed/total:null;
  if(loss===null&&concealment===null)continue;
  samples.push({loss,concealment,jitterMs:finite(b.jitter)?b.jitter*1000:null});
 }
 if(!samples.length)return null;
 const max=k=>{const values=samples.map(s=>s[k]).filter(finite);return values.length?Math.max(...values):null;};
 return {loss:max('loss'),concealment:max('concealment'),jitterMs:max('jitterMs')};
}
export function speechHealthStep(old,samples){
 const known=samples.filter(Boolean);
 const bad=known.some(s=>(s.loss!==null&&s.loss>=.08)||(s.concealment!==null&&s.concealment>=.12));
 if(!known.length)return {status:'unknown',bad:0,good:0,measured:0};
 const badCount=bad?(old?.bad||0)+1:0,good=bad?0:(old?.good||0)+1;
 const status=badCount>=2?'degraded':old?.status==='degraded'&&good<3?'degraded':bad?'checking':good>=2?'stable':'checking';
 return {status,bad:Math.min(badCount,2),good:Math.min(good,3),measured:known.length};
}
