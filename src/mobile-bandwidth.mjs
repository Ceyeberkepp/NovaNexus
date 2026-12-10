// Camera-only adaptation. Browser congestion control remains authoritative.
// No ICE restart, sender parameter overrides or audio changes.
export function bandwidthStep(previous,sample,ceiling=1080){
 const old=previous||{height:ceiling,bad:0,good:0};
 if(!sample||!Number.isFinite(sample.bps)||sample.bps<=0)return {...old,bad:0,good:0};
 const h=old.height;
 const bad=sample.limited&&sample.bps<(h>=1080?1500000:h>=720?650000:0);
 const good=!sample.limited&&sample.bps>=(h<720?1400000:2800000)&&sample.rtt!==null&&sample.rtt<.2;
 const b=bad?old.bad+1:0,g=good?old.good+1:0;
 const next=b>=3?(h>720?720:h>360?360:h):g>=8?Math.min(ceiling,h<720?720:1080):h;
 return next===h?{height:h,bad:Math.min(b,3),good:Math.min(g,8)}:{height:next,bad:0,good:0};
}
export function uplinkSample(report){
 let pair=null,selected=null,limited=false,video=false;
 report?.forEach?.(s=>{if(s.type==='transport'&&s.selectedCandidatePairId)selected=s.selectedCandidatePairId;if(s.type==='candidate-pair'&&s.state==='succeeded'&&(s.nominated||s.selected))pair=s;if(s.type==='outbound-rtp'&&(s.kind||s.mediaType)==='video'&&s.active!==false){video=true;limited||=s.qualityLimitationReason==='bandwidth';}});
 if(selected)pair=report.get?.(selected)||pair;
 if(!video||!Number.isFinite(pair?.availableOutgoingBitrate))return null;
 return {bps:pair.availableOutgoingBitrate,limited,rtt:Number.isFinite(pair.currentRoundTripTime)?pair.currentRoundTripTime:null};
}

// Use the SDK-supported dual connection mode for an explicit A/B trial.
// Preserve the proven shared connection by default on every device.
export function useSharedPeerConnection(mode,mobile=false){return mode!=='separate';}
