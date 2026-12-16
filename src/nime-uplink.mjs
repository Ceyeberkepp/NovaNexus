// Read-only NIME analysis: estimates are not actual delivered video rates.
export function collectUplinkCounters(report){
 const streams={};
 report?.forEach?.(s=>{
  if(s.type!=='outbound-rtp'||(s.kind||s.mediaType)!=='video'||s.isRemote||s.active===false)return;
  if(typeof s.id!=='string'||!Number.isFinite(s.timestamp)||!Number.isFinite(s.bytesSent)||s.bytesSent<0)return;
  streams[s.id]={timestamp:s.timestamp,bytes:s.bytesSent,frames:Number.isFinite(s.framesEncoded)?s.framesEncoded:null,limitation:s.qualityLimitationReason||null};
 });
 return streams;
}
export function measureUplink(previous,current){
 const ids=Object.keys(current||{});
 if(!ids.length||!previous||Object.keys(previous).length!==ids.length)return null;
 let bitrate=0,frames=0,framesKnown=true;
 for(const id of ids){
  const a=previous[id],b=current[id];
  if(!a)return null;
  const seconds=(b.timestamp-a.timestamp)/1000;
  if(seconds<=0||seconds>15||b.bytes<a.bytes)return null;
  bitrate+=(b.bytes-a.bytes)*8/seconds;
  if(a.frames===null||b.frames===null||b.frames<a.frames)framesKnown=false;
  else frames+=b.frames-a.frames;
 }
 return {bitrate:Math.round(bitrate),frames:framesKnown?frames:null,bandwidthLimited:ids.some(id=>current[id].limitation==='bandwidth'),cpuLimited:ids.some(id=>current[id].limitation==='cpu')};
}
export function classifyUplink(measurement,estimate){
 if(!measurement)return 'measuring';
 if(measurement.bitrate===0&&measurement.frames===0)return 'no-outgoing-video-progress';
 if(measurement.cpuLimited&&measurement.bandwidthLimited)return 'mixed-limitation';
 if(measurement.cpuLimited)return 'cpu-limited';
 if(measurement.bandwidthLimited)return 'bandwidth-limited';
 if(Number.isFinite(estimate)&&estimate>0&&estimate<1000000)return 'low-estimate-only';
 return 'no-reported-limitation';
}
