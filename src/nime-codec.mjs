// Passive codec performance measurements. Never change negotiated codecs.
export function codecCounters(report,local){
 const result=Object.create(null);
 report?.forEach?.(s=>{
  if(s.type!==(local?'outbound-rtp':'inbound-rtp')||(s.kind||s.mediaType)!=='video'||s.isRemote||s.active===false||typeof s.id!=='string')return;
  const frames=local?s.framesEncoded:s.framesDecoded;
  const seconds=local?s.totalEncodeTime:s.totalDecodeTime;
  if(!Number.isFinite(frames)||frames<0||!Number.isFinite(seconds)||seconds<0||!Number.isFinite(s.timestamp))return;
  result[s.id]={frames,seconds,at:s.timestamp,codec:s.codecId??null};
 });
 return result;
}
export function codecWorkload(previous,current){
 const samples=[];
 for(const [id,b] of Object.entries(current||{})){
  const a=previous?.[id];
  if(!a||a.codec!==b.codec||b.frames<=a.frames||b.seconds<a.seconds)continue;
  const elapsed=(b.at-a.at)/1000;
  if(!Number.isFinite(elapsed)||elapsed<=0||elapsed>15)continue;
  const frames=b.frames-a.frames,seconds=b.seconds-a.seconds;
  const fps=frames/elapsed,msPerFrame=seconds*1000/frames;
  samples.push({fps,msPerFrame,processingRatio:seconds/elapsed});
 }
 return samples;
}
export function codecPressure(samples){
 if(!samples?.length)return 'unavailable';
 // Advisory: aggregate codec time can reflect parallel work, not CPU utilization.
 return samples.some(s=>s.processingRatio>=0.8)?'high processing workload':'no high processing workload measured';
}
