// Audio loss is measured over matching RTP intervals, not lifetime totals.
export function audioReceiveCounters(report){
 const out={};report?.forEach?.(s=>{if(s.type==='inbound-rtp'&&(s.kind||s.mediaType)==='audio'&&s.id&&Number.isFinite(s.timestamp))out[s.id]={t:s.timestamp,received:s.packetsReceived,lost:s.packetsLost,concealed:s.concealedSamples,total:s.totalSamplesReceived};});return out;
}
export function audioDistress(before,after){
 if(!before||!after)return null;
 let known=false,bad=false;
 for(const [id,b] of Object.entries(after)){const a=before[id];if(!a||b.t<=a.t||b.t-a.t>10000)continue;
 const delta=k=>Number.isFinite(a[k])&&Number.isFinite(b[k])&&b[k]>=a[k]?b[k]-a[k]:null;
 const received=delta('received'),lost=delta('lost'),concealed=delta('concealed'),total=delta('total');
 if(received!==null&&lost!==null&&received+lost>=20){known=true;bad||=lost/(received+lost)>=.08;}
 if(concealed!==null&&total!==null&&total>=8000){known=true;bad||=concealed/total>=.12;}
 }return known?bad:null;
}
export function audioGuardStep(old,bad,now){
 const s=old||{count:0,until:0,cooldown:0};
 if(s.until>now)return s;
 if(s.until)return {count:0,until:0,cooldown:now+30000};
 const count=bad===true&&now>=s.cooldown?s.count+1:0;
 return count>=2?{count:0,until:now+20000,cooldown:0}:{...s,count};
}
