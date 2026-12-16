import {benchmarkProfiles} from './nime-benchmark-profiles.mjs';

const codecs=['h264','vp8','vp9','av1'];
const preferences=['no-preference','prefer-hardware','prefer-software'];
const median=xs=>{const a=[...xs].sort((x,y)=>x-y);const i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
const finitePositive=x=>Number.isFinite(x)&&x>0;

// Local synthetic evidence only. Never changes the production codec or asserts
// hardware use, remote decoder interoperability, or sustained call quality.
export function rankLabCodecs(results,{profile='720p30',acceleration='no-preference',currentCodec}={}){
 if(!Object.hasOwn(benchmarkProfiles,profile)||!preferences.includes(acceleration))throw Error('Invalid selection profile');
 const {width,height,fps}=benchmarkProfiles[profile];
 const groups=new Map();
 for(const r of (Array.isArray(results)?results:[]).slice(-48)){
  if(!r||r.profile!==profile||r.accelerationRequested!==acceleration||!codecs.includes(r.codec))continue;
  const g=groups.get(r.codec)||[];g.push(r);groups.set(r.codec,g);
 }
 const ranking=[];
 for(const [codec,all] of groups){
  // Compare two most recent independent trial entries, including failures.
  const last=all.slice(-2);
  if(last.length!==2||!last.every(r=>r.status==='complete'&&r.frameIntegrity===true&&r.width===width&&r.height===height&&r.targetFps===fps&&r.submittedFrames===30&&r.decodedFrames===30&&finitePositive(r.encodeMs)&&finitePositive(r.decodeMs)&&finitePositive(r.bytes)))continue;
  const encodeFps=median(last.map(r=>30000/r.encodeMs));
  const decodeFps=median(last.map(r=>30000/r.decodeMs));
  const minFps=Math.min(...last.flatMap(r=>[30000/r.encodeMs,30000/r.decodeMs]));
  ranking.push({codec,encodeFps,decodeFps,minFps,headroom:minFps/fps,medianBytes:median(last.map(r=>r.bytes)),trials:2});
 }
 ranking.sort((a,b)=>b.headroom-a.headroom||a.medianBytes-b.medianBytes||a.codec.localeCompare(b.codec));
 const baseline=ranking.find(r=>r.codec===currentCodec);
 const best=ranking[0];
 if(!best||!baseline)return {status:'insufficient-baseline',candidate:null,ranking};
 if(best.codec===currentCodec||best.headroom<1.25||best.headroom<baseline.headroom*1.2)return {status:'retain-current',candidate:null,ranking};
 return {status:'candidate-for-isolated-test',candidate:best.codec,ranking};
}
