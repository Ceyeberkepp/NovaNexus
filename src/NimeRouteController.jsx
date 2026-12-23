import {useEffect,useState} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {videoTransportPair,summarizeICETransport} from './meeting-diagnostics.mjs';
import {routeTrialStep} from './nime-route.mjs';
export default function NimeRouteController({onTrial,prefs,transportPolicy,allowTrial=false}){
 const room=useRoomContext(),[eligible,setEligible]=useState(false);
 useEffect(()=>{
  let live=true,busy=false,state=null,good=0,trackRef=null,lastGoodAt=0;
  const tick=async()=>{
   if(busy||!live)return;
   if(room.state!=='connected'||document.visibilityState!=='visible'||!room.remoteParticipants.size){state=null;good=0;setEligible(false);return;}
   const pub=room.localParticipant.getTrackPublication(Track.Source.Camera),track=pub?.track;
   if(!track||pub.isMuted){state=null;good=0;setEligible(false);return;}
   if(track!==trackRef){trackRef=track;state=null;good=0;}
   busy=true;
   try{
    const report=await track.getRTCStatsReport?.();
    if(!live||room.state!=='connected'||room.localParticipant.getTrackPublication(Track.Source.Camera)?.track!==track)return;
    const pair=videoTransportPair(report),ice=summarizeICETransport(report,'outbound-rtp');
    let bandwidth=false,active=false;
    report?.forEach?.(s=>{if(s.type==='outbound-rtp'&&(s.kind||s.mediaType)==='video'&&s.active!==false&&!s.isRemote){active=true;if(s.qualityLimitationReason==='bandwidth')bandwidth=true;}});
    const now=Date.now();
    state=routeTrialStep(state,{route:pair?.id,external:ice?.candidateType==='srflx'||ice?.candidateType==='prflx',limitation:bandwidth?'bandwidth':'other',bps:pair?.availableOutgoingBitrate},now);
    const sharing=!!room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;
    setEligible(state.eligible&&!sharing&&transportPolicy==='all'&&(prefs.callMediaRoute||'auto')==='auto');
    // Only learn from sustained relay headroom, not a successful handshake.
    if(active&&ice?.relayed&&!bandwidth&&pair?.availableOutgoingBitrate>=2500000&&now-lastGoodAt<=12000)good++;else good=active&&ice?.relayed&&!bandwidth&&pair?.availableOutgoingBitrate>=2500000?1:0;
    lastGoodAt=now;
    if(good>=12&&navigator.connection?.type==='cellular')try{sessionStorage.setItem('novanexus.nime.relay-hint',JSON.stringify({verified:true,at:now}));}catch{}
   }catch{state=null;good=0;if(live)setEligible(false);}finally{busy=false;}
  };
  const timer=setInterval(tick,5000);void tick();
  return()=>{live=false;clearInterval(timer);};
 },[room,prefs.callMediaRoute,transportPolicy]);
 return eligible&&allowTrial?<div role="status" className="nexus-media-warning" style={{pointerEvents:'auto',top:110}}>NIME detected sustained external upload restriction. <button type="button" className="underline font-bold" onClick={()=>{setEligible(false);onTrial?.();}}>Try alternate relay route</button> (brief reconnection).</div>:null;
}
