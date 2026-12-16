// Observational comparison only. No reconnects, policy changes or estimated-rate substitution.
const median=values=>{const a=[...values].sort((x,y)=>x-y);return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2;};
const valid=s=>s&&Number.isFinite(s.atMs)&&Number.isFinite(s.measuredBps)&&s.measuredBps>=0&&Number.isFinite(s.frames)&&s.frames>0&&typeof s.profile==='string'&&s.profile.length>0&&typeof s.pathKey==='string'&&s.pathKey.length>0&&['direct','relay'].includes(s.kind)&&['udp','tcp'].includes(s.protocol);
export function compareNimeRoutes(samples){
 const runs=[];
 let run=null;
 for(const s of (samples||[]).slice(-150)){
  if(!valid(s)){run=null;continue;}
  const key=JSON.stringify([s.kind,s.protocol,s.relayProtocol||null,s.profile,s.pathKey]);
  if(!run||run.key!==key||s.atMs<=run.last||s.atMs-run.last>10000){run={key,kind:s.kind,profile:s.profile,protocol:s.protocol,relayProtocol:s.relayProtocol||null,first:s.atMs,last:s.atMs,rows:[]};runs.push(run);}
  run.last=s.atMs;run.rows.push(s);
 }
 const ready=runs.filter(r=>r.rows.length>=8&&r.last-r.first>=28000);
 const relay=ready.filter(r=>r.kind==='relay').at(-1);
 const direct=relay&&ready.filter(r=>r.kind==='direct'&&r.profile===relay.profile&&r.last<relay.first&&relay.first-r.last<=120000).at(-1);
 if(!direct||!relay)return {status:'insufficient-comparable-samples'};
 const summarize=r=>({samples:r.rows.length,protocol:r.protocol,relayProtocol:r.relayProtocol,medianBps:median(r.rows.map(s=>s.measuredBps)),medianRttMs:r.rows.every(s=>Number.isFinite(s.rttMs)&&s.rttMs>=0)?median(r.rows.map(s=>s.rttMs)):null});
 const a=summarize(direct),b=summarize(relay);
 const change=a.medianBps>0?(b.medianBps-a.medianBps)/a.medianBps:null;
 return {status:'observed-comparison',direct:a,relay:b,bitrateChange:change};
}
