// NIME's bounded route trial. Native WebRTC congestion control stays authoritative.
// Never disconnect a working call solely for a low bandwidth estimate.
export function routeTrialStep(previous,sample,now){
 const old=previous||{route:null,since:null,count:0,eligible:false};
 const bad=sample?.external===true&&sample?.limitation==='bandwidth'&&Number.isFinite(sample.bps)&&sample.bps>0&&sample.bps<1000000;
 if(!bad||!sample.route)return {route:null,since:null,count:0,eligible:false};
 const same=old.route===sample.route&&old.since!==null&&now>=old.since&&now-(old.last??now)<=12000;
 const since=same?old.since:now,count=same?old.count+1:1;
 return {route:sample.route,since,last:now,count,eligible:count>=12&&now-since>=55000};
}
export function chooseNimePolicy({preference,attempt=0,learned=false,network}={}){
 if(preference==='relay-only')return 'relay';
 if(preference==='relay')return attempt===0?'relay':'all';
 // Only a known cellular connection may reuse an earlier measured result.
 // Safari and browsers without network type retain their existing policy.
 if(attempt===0&&learned&&network==='cellular')return 'relay';
 return attempt===1&&!learned?'relay':'all';
}
export function readNimeHint(storage,now=Date.now()){
 try{const h=JSON.parse((storage||globalThis.sessionStorage).getItem('novanexus.nime.relay-hint')||'null');return !!(h&&h.verified===true&&Number.isFinite(h.at)&&now>=h.at&&now-h.at<3600000);}catch{return false;}
}
