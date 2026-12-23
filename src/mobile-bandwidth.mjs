import {videoTransportPair} from './meeting-diagnostics.mjs';
// Camera-only adaptation. Browser congestion control remains authoritative.
// No ICE restart, sender parameter overrides or audio changes.
export function bandwidthStep(previous,sample,ceiling=1080){
 const old=previous||{height:ceiling,bad:0,good:0};
 if(!sample||!Number.isFinite(sample.bps)||sample.bps<=0)return {...old,bad:0,good:0};
 const h=old.height;
 const bad=sample.limited&&sample.bps<(h>=1080?1500000:h>=720?650000:0);
 // A low capture can suppress probing: allow a bounded upward trial only
 // after sustained unconstrained transmission, low RTT and sufficient headroom.
 const good=sample.limitation?sample.limitation==='none':sample.limited===false;
 const recover=good&&sample.bps>=(h<720?900000:1800000)&&Number.isFinite(sample.rtt)&&sample.rtt>=0&&sample.rtt<.2;
 const b=bad?old.bad+1:0,g=recover?old.good+1:0;
 const next=b>=3?(h>720?720:h>360?360:h):g>=8?Math.min(ceiling,h<720?720:1080):h;
 return next===h?{height:h,bad:Math.min(b,3),good:Math.min(g,8)}:{height:next,bad:0,good:0};
}
export function uplinkSample(report){
 const pair=videoTransportPair(report);
 const reasons=[];
 report?.forEach?.(s=>{if(s.type==='outbound-rtp'&&(s.kind||s.mediaType)==='video'&&s.active!==false&&!s.isRemote)reasons.push(s.qualityLimitationReason);});
 if(!reasons.length||!Number.isFinite(pair?.availableOutgoingBitrate))return null;
 const limitation=reasons.includes('bandwidth')?'bandwidth':reasons.includes('cpu')?'cpu':reasons.every(r=>r==='none')?'none':'unknown';
 if(limitation==='unknown')return null;
 return {bps:pair.availableOutgoingBitrate,limited:limitation==='bandwidth',limitation,rtt:Number.isFinite(pair.currentRoundTripTime)?pair.currentRoundTripTime:null,route:pair.id||null};
}

// Use the SDK-supported dual connection mode for an explicit A/B trial.
// Preserve the proven shared connection by default on every device.
export function useSharedPeerConnection(mode,mobile=false){return mode!=='separate';}

// Reconcile requested capture with real camera settings after applyConstraints.
export function captureTier(settings,ceiling=1080){const w=settings?.width,h=settings?.height;if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return null;const edge=Math.min(w,h);return Math.min(ceiling,edge<=400?360:edge<=800?720:1080);}

// Never compound the browser's own bandwidth-driven resolution reduction.
// Capture relief is a temporary intervention, not a permanent quality ceiling.
export function captureReliefStep(old,sample,now){
 const state=old||{bad:0,until:0,cooldown:0};
 if(state.until){if(now>=state.until)return {state:{bad:0,until:0,cooldown:now+90000},action:'restore'};return {state,action:null};}
 const bad=sample?.limitation==='cpu'&&Number.isFinite(sample.rtt)&&sample.rtt>=0&&sample.rtt<.2;
 const count=bad&&now>=state.cooldown?state.bad+1:0;
 return count>=3?{state:{bad:0,until:now+30000,cooldown:0},action:'relieve'}:{state:{...state,bad:count},action:null};
}
