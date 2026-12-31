import SpeechConnectionHealth from './SpeechConnectionHealth';
import {collectUplinkCounters,measureUplink,classifyUplink} from './nime-uplink.mjs';
import {codecCounters,codecWorkload,codecPressure} from './nime-codec.mjs';
import {adviseCodec} from './nime-codec-advisor.mjs';
import {probeNimeCapabilities} from './nime-capabilities.mjs';
import {compareNimeRoutes} from './nime-route-comparison.mjs';
import {videoLatencyCounters,videoLatencyInterval} from './video-latency.mjs';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {RoomEvent,Track} from 'livekit-client';
import {summarizeRoom,explainCameraState,summarizeVideoRtpStats,summarizeICETransport,advanceRemoteVideoHealth,remoteVideoTrackChanged,videoQualityLayers,videoTransportPair,videoFeedback,outgoingVideoQualitySample,safeCallReport} from './meeting-diagnostics.mjs';

import {mediaInterval,advanceQuality,cameraProfile,cameraDegradationPreference,actualCameraProfile} from './media-quality.mjs';
const WATCHED=[
 RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,
 RoomEvent.TrackPublished,RoomEvent.TrackUnpublished,
 RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,
 RoomEvent.TrackSubscriptionFailed,RoomEvent.TrackSubscriptionStatusChanged,
 RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,
 RoomEvent.ConnectionStateChanged,RoomEvent.Reconnecting,RoomEvent.Reconnected
];
export default function MeetingDiagnostics({room,expanded=false,onClose,preferredQuality,preferredFps,videoPriority,requestedRoute,transportPolicy,routeAttempt=0,nimeComparisonSession}){
 const [codecCapabilities,setCodecCapabilities]=useState(null);
 useEffect(()=>{
  if(!expanded)return;
  let active=true;
  probeNimeCapabilities({sender:globalThis.RTCRtpSender,mediaCapabilities:globalThis.navigator?.mediaCapabilities}).then(result=>{if(active)setCodecCapabilities(result)}).catch(()=>{});
  return()=>{active=false;};
 },[expanded]);
 const [snapshot,setSnapshot]=useState(()=>summarizeRoom(room));
 const [errors,setErrors]=useState([]);
 const [copyStatus,setCopyStatus]=useState(''),[manualReport,setManualReport]=useState('');
 const [videoStats,setVideoStats]=useState({});
 const [remoteVideoHealth,setRemoteVideoHealth]=useState({});
 const healthRef=useRef({});
 const [icePath,setIcePath]=useState(null);
 const lastFrames=useRef({});
 const qualityRef=useRef({});
 const previousTracks=useRef({});
 const latencyRef=useRef({});
 const codecRef=useRef({});
 const uplinkRef=useRef(null);
 const routeHistory=useRef([]);
 const fallbackComparison=useRef({rows:[],sequence:0});
 const comparisonSession=nimeComparisonSession||fallbackComparison.current;
 const routeCompareTrack=useRef({track:null,pair:null,sequence:0});
 const [routeComparison,setRouteComparison]=useState(()=>compareNimeRoutes(comparisonSession.rows));
 const [routeSamples,setRouteSamples]=useState([]);
 useEffect(()=>{
  let live=true;
  let sampling=false;
  qualityRef.current={};uplinkRef.current=null;
  const sample=async()=>{
   if(sampling||document.visibilityState!=='visible')return;
   sampling=true;
   try{
   const participants=[room.localParticipant,...Array.from(room.remoteParticipants.values())].filter(Boolean);
   const currentTracks={};
   for(const p of participants){
     const key=p.sid||p.identity;
     if(!key)continue;
     const publication=Array.from(p.trackPublications.values()).find(pub=>pub.source===Track.Source.Camera);
     const track=publication?.track||null;
     currentTracks[key]=track;
     if(Object.prototype.hasOwnProperty.call(previousTracks.current,key)&&remoteVideoTrackChanged(previousTracks.current[key],track)){
       delete lastFrames.current[key];
       delete healthRef.current[key];
       delete qualityRef.current[key];delete latencyRef.current[key];delete codecRef.current[key];
     }
   }
   previousTracks.current=currentTracks;
   const results=await Promise.all(participants.map(async p=>{
     const publication=Array.from(p.trackPublications.values()).find(pub=>pub.source===Track.Source.Camera);
     const track=publication?.track;
     const key=p.sid||p.identity;
     if(!track||typeof track.getRTCStatsReport!=='function')return [key,null];
     try{
       const report=await track.getRTCStatsReport();
       const stats=summarizeVideoRtpStats(report,!!p.isLocal);
       const codecCurrent=codecCounters(report,!!p.isLocal);
       const codecMetrics=codecWorkload(codecRef.current[key],codecCurrent);
       if(live)codecRef.current[key]=codecCurrent;
       let measuredUplink=null;
       if(p.isLocal){
        const current=collectUplinkCounters(report);
        const prior=uplinkRef.current;
        measuredUplink=measureUplink(prior?.track===track?prior.counters:null,current);
        if(live)uplinkRef.current={track,counters:current};
       }
       const counters=p.isLocal?null:videoLatencyCounters(report);
       const playoutDelay=videoLatencyInterval(latencyRef.current[key],counters);
       if(live)latencyRef.current[key]=counters;
       const previous=lastFrames.current[key];
       const prior=qualityRef.current[key]||{};
       const samples={};
       const hardware=[];
       const source=[];
       const pair=videoTransportPair(report,p.isLocal?'outbound-rtp':'inbound-rtp');
       report?.forEach?.(s=>{if(s.type==='media-source'&&(s.kind==='video'||s.mediaType==='video'))source.push({width:s.width??null,height:s.height??null,fps:s.framesPerSecond??null});});
       report?.forEach?.(s=>{
         if(s.type!==(p.isLocal?'outbound-rtp':'inbound-rtp')||(s.kind||s.mediaType)!=='video'||s.isRemote)return;
         const codec=report.get(s.codecId);
         const implementation=p.isLocal?s.encoderImplementation:s.decoderImplementation;
         const efficient=p.isLocal?s.powerEfficientEncoder:s.powerEfficientDecoder;
         hardware.push({codec:codec?.mimeType||null,implementation:typeof implementation==='string'?implementation.slice(0,120):null,powerEfficient:typeof efficient==='boolean'?efficient:null,limitation:s.qualityLimitationReason||null});
         const peer=p.isLocal?videoFeedback(report,s):null;
         const current=p.isLocal?outgoingVideoQualitySample(s,peer,pair):{id:s.id,timestamp:s.timestamp,bytes:s.bytesReceived,packetsReceived:s.packetsReceived,packetsLost:s.packetsLost,rtt:pair?.currentRoundTripTime,jitter:s.jitter,limitation:s.qualityLimitationReason};
         const previous=prior[s.id]?.current;
         const comparable=p.isLocal&&previous?.feedbackId!==current.feedbackId?{...previous,packetsReceived:undefined,packetsLost:undefined}:previous;
         const interval=mediaInterval(comparable,current);
         if(interval&&p.isLocal&&current.feedbackFraction!==null)interval.loss=current.feedbackFraction;
         samples[s.id]={current,interval,quality:advanceQuality(prior[s.id]?.quality,interval)};
       });
       if(live)qualityRef.current[key]=samples;
       const quality=Object.values(samples).map(({interval,quality})=>({interval,quality}));
       const capture=track.mediaStreamTrack?.getSettings?.()||{};
       const dimensions=Number.isFinite(capture.width)&&Number.isFinite(capture.height)?{width:capture.width,height:capture.height,fps:Number.isFinite(capture.frameRate)?capture.frameRate:null}:null;
       if(p.isLocal&&live){const previous=routeCompareTrack.current;const pairId=pair?.id??null;if(previous.track!==track||previous.pair!==pairId){routeCompareTrack.current={track,pair:pairId,sequence:++comparisonSession.sequence};}}
       return [key,stats?{...stats,codecMetrics,measuredUplink,playoutDelay,quality,hardware,source,capture:p.isLocal?dimensions:null,received:p.isLocal?null:dimensions,availableOutgoingBitrate:Number.isFinite(pair?.availableOutgoingBitrate)?pair.availableOutgoingBitrate:null,publishedDimensions:publication?.dimensions?{width:publication.dimensions.width,height:publication.dimensions.height}:null,layers:videoQualityLayers(report,!!p.isLocal),ice:summarizeICETransport(report,p.isLocal?'outbound-rtp':'inbound-rtp'),deltaFrames:previous===undefined?null:Math.max(0,stats.frames-previous)}:null];
     }catch{return [key,null];}
   }));
   if(!live)return;
   const next=Object.fromEntries(results.filter(([key])=>!!key));
   lastFrames.current=Object.fromEntries(results.filter(([,value])=>value).map(([key,value])=>[key,value.frames]));
   setVideoStats(next);
   const local=participants.find(p=>p.isLocal),v=local&&next[local.sid||local.identity];
   if(v?.ice?.state==='connected'){
    const rates=v.quality.map(q=>q.interval?.bitrate).filter(Number.isFinite);
    const sample={at:new Date().toISOString(),route:v.ice.relayed?'relay':v.ice.candidateType,protocol:v.ice.protocol,relayProtocol:v.ice.relayProtocol??null,estimatedBps:v.availableOutgoingBitrate,videoBps:rates.length?rates.reduce((a,b)=>a+b,0):null,limitations:v.hardware.map(h=>h.limitation),rttMs:v.quality.map(q=>Number.isFinite(q.interval?.rtt)?Math.round(q.interval.rtt*1000):null)};
    routeHistory.current=[...routeHistory.current.slice(-149),sample];setRouteSamples(routeHistory.current);
    const measured=v.measuredUplink;
    const capture=v.capture;
    const codecs=[...new Set(v.hardware.map(h=>h.codec).filter(Boolean))];
    const profile=capture?.width&&capture?.height&&capture?.fps&&codecs.length===1?JSON.stringify([capture.width,capture.height,Math.round(capture.fps),codecs[0],v.layers.length]):null;
    const rtts=sample.rttMs.filter(Number.isFinite);
    const kind=v.ice.relayed?'relay':['srflx','prflx'].includes(v.ice.candidateType)?'direct':null;
    const row={atMs:Date.now(),kind,protocol:v.ice.protocol,relayProtocol:v.ice.relayProtocol,profile,pathKey:routeCompareTrack.current.pair?String(routeCompareTrack.current.sequence):null,measuredBps:measured?.bitrate,frames:measured?.frames,rttMs:rtts.length?Math.max(...rtts):null};
    comparisonSession.rows=[...comparisonSession.rows.slice(-149),row];
    setRouteComparison(compareNimeRoutes(comparisonSession.rows));
   }
   const health={};
   for(const p of participants){
     if(p.isLocal)continue;
     const key=p.sid||p.identity;
     if(!key)continue;
     const publication=Array.from(p.trackPublications.values()).find(pub=>pub.source===Track.Source.Camera);
     const active=!!publication&&!publication.isMuted&&publication.isSubscribed===true&&!!publication.track;
     const current=advanceRemoteVideoHealth(healthRef.current[key],next[key],active);
     health[key]=current;
   }
   healthRef.current=health;
   setRemoteVideoHealth(health);
   const selected=results.find(([,value])=>value?.ice);
   setIcePath(selected?.[1]?.ice||null);
   for(const key of Object.keys(qualityRef.current))if(!currentTracks[key])delete qualityRef.current[key];
   for(const key of Object.keys(codecRef.current))if(!currentTracks[key])delete codecRef.current[key];
   }finally{sampling=false;}
  };
  sample();
  const timer=setInterval(sample,4000);
  return ()=>{live=false;clearInterval(timer)};
 },[room]);
 const refresh=useCallback(()=>setSnapshot(summarizeRoom(room)),[room]);
 useEffect(()=>{
   const onSubscriptionFailure=(sid,error,participant)=>{
     const name=participant?.name||'Remote participant';
     setErrors(previous=>[...previous.slice(-3),String(name).slice(0,60)+': remote track subscription failed'+(error?.message?': '+String(error.message).slice(0,100):'')]);
     refresh();
   };
   WATCHED.forEach(event=>room.on(event,refresh));
   room.on(RoomEvent.TrackSubscriptionFailed,onSubscriptionFailure);
   refresh();
   const timer=setInterval(refresh,3000);
   return ()=>{clearInterval(timer);WATCHED.forEach(event=>room.off(event,refresh));room.off(RoomEvent.TrackSubscriptionFailed,onSubscriptionFailure)};
 },[room,refresh]);
 const latestRoute=routeSamples.at(-1);
 const recentRoute=routeSamples.slice(-5);
 const constrainedRoute=recentRoute.length===5&&recentRoute.every(s=>s.route!=='relay'&&s.route===latestRoute.route&&s.protocol===latestRoute.protocol&&s.limitations.includes('bandwidth')&&Number.isFinite(s.estimatedBps)&&s.estimatedBps<1000000);
 const warning=snapshot.participants.find(p=>!p.isLocal&&p.cameraState!=='video-active'&&p.cameraState!=='camera-off');
 const badConnection=snapshot.connectionState!=='connected';
 const stalled=snapshot.participants.find(p=>!p.isLocal&&['decode-stalled','no-video-packets'].includes(remoteVideoHealth[p.participantKey]?.status));
 return <>
   {(warning||badConnection||stalled)&&!expanded&&<div role="status" className="nexus-media-warning">
      {badConnection?'Media: '+snapshot.connectionState:stalled?stalled.name+': '+(remoteVideoHealth[stalled.participantKey]?.status==='decode-stalled'?'Video packets received but no new frames decoded':'No new remote video packets or decoded frames'):warning?.name+': '+explainCameraState(warning.cameraState)}
   </div>}
   {expanded&&<div className="nexus-media-diagnostics" role="dialog" aria-label="Meeting media diagnostics">
     <div className="nexus-drawer-head"><h2>Call health</h2><button type="button" onClick={onClose} aria-label="Close media diagnostics">✕</button></div>
     <div className="space-y-4 overflow-y-auto p-4 text-xs">
       <div className="rounded-lg border border-zinc-700 p-3"><strong>NIME video capability probe (720p / 30 FPS)</strong><p className="text-zinc-400">Browser-reported capability hints only. Actual negotiated codec and hardware usage appear in live stream diagnostics below.</p>{codecCapabilities===null?<p>Capability information unavailable or measuring.</p>:codecCapabilities.length===0?<p>No recognized RTP video codecs reported.</p>:codecCapabilities.map(c=><p key={c.codec}>{c.codec.toUpperCase()} · {c.supported===null?'support unknown':c.supported?'supported':'configuration not supported'} · {c.smooth===null?'smoothness unknown':c.smooth?'smooth predicted':'smoothness not predicted'} · {c.powerEfficient===null?'efficiency unknown':c.powerEfficient?'power-efficient predicted':'not power-efficient predicted'}</p>)}</div>
       <p>Connection: <strong>{snapshot.connectionState}</strong>. {snapshot.remoteCount} remote participant(s).</p>
       <SpeechConnectionHealth room={room}/>
       <p>Requested at join: <strong>{requestedRoute==='relay-only'?'TURN only':requestedRoute==='relay'?'Prefer TURN':'Automatic'}</strong> · Active ICE policy: <strong>{transportPolicy||'all'}</strong> · Recovery attempt: {routeAttempt}</p>
       {requestedRoute==='relay'&&transportPolicy==='all'&&<p role="status" className="text-amber-300">TURN preference fell back to normal ICE selection. Relay performance has not been verified.</p>}
       {transportPolicy==='relay'&&latestRoute&&latestRoute.route!=='relay'&&<p role="alert" className="text-amber-300">Relay policy requested but outgoing camera statistics show a non-relay candidate. Do not count this as a successful TURN trial.</p>}
       <p>ICE selected route: <strong>{icePath?.state==='connected'?(icePath.relayed?'TURN relay':icePath.candidateType==='srflx'?'NAT/STUN direct':icePath.candidateType==='host'?'Local/direct':'Peer-reflexive/direct'):'Not established or unavailable'}</strong>{icePath?.protocol&&icePath.state==='connected'?` via ${icePath.protocol.toUpperCase()}`:''}.</p>
       {icePath?.state==='connected'&&!icePath.relayed&&<p className="text-amber-300">Direct media is working for this peer path. Restrictive corporate/mobile networks may still need a reachable TURN/TLS relay on TCP 443.</p>}
       {icePath?.state==='no-selected-pair'&&<p className="text-amber-300">No selected ICE candidate pair in available media stats. Check external media port forwarding or TURN relay access.</p>}
       {constrainedRoute&&<p className="text-amber-300">Sustained outgoing bandwidth restriction on direct media. A controlled TURN relay comparison is recommended: save Media network route → Prefer TURN relay in Video settings, then rejoin. Check actual outgoing route before comparing. No automatic disconnect.</p>}
       <div className="rounded-lg border border-zinc-700 p-3"><strong>NIME direct / relay comparison</strong>{routeComparison.status==='observed-comparison'?<><p>Direct: {Math.round(routeComparison.direct.medianBps/1000)} kbps · Relay: {Math.round(routeComparison.relay.medianBps/1000)} kbps (median measured outgoing video).</p><p>Direct RTT: {routeComparison.direct.medianRttMs??'Unavailable'} · Relay RTT: {routeComparison.relay.medianRttMs??'Unavailable'} ms.</p><p className="text-zinc-400">Observational comparison at matching capture and codec settings; scene motion and network conditions can differ. No automatic route change.</p></>:<p className="text-zinc-400">Waiting for comparable direct and relay samples: at least 28 seconds each, same capture profile, active video. No automatic reconnect.</p>}</div>
       <p>Outgoing route history: {routeSamples.length} samples (up to 10 minutes, no IP addresses or credentials).</p>
       {snapshot.participants.map((p,i)=><div key={p.participantKey||i} className="rounded-xl border border-zinc-700 p-3">
         <div className="mb-1 font-semibold">{p.name} {p.isLocal?'(you)':''}</div>
         <p>{explainCameraState(p.cameraState)}</p>
         {!p.isLocal&&remoteVideoHealth[p.participantKey]?.status==='decode-stalled'&&<p className="mt-2 font-semibold text-amber-300">Black video suspected: RTP packets continue, but video frames are not decoding. Check browser decoder, codec negotiation, and hardware acceleration.</p>}
         {!p.isLocal&&remoteVideoHealth[p.participantKey]?.status==='no-video-packets'&&<p className="mt-2 font-semibold text-amber-300">Remote video stalled: no additional RTP packets or decoded frames across three samples. Check ICE media forwarding, TURN/TLS, and sender publication.</p>}
         {!p.isLocal&&p.cameraPublished&&<p>Remote camera subscribed: {p.cameraSubscribed?'Yes':'Not yet'}</p>}
         {(()=>{
           const video=videoStats[p.participantKey];
           if(!video)return <p className="mt-1 text-zinc-500">RTP video statistics are not available yet.</p>;
           return <div className="mt-2 text-zinc-300">
             {p.isLocal&&<p>Requested camera: {cameraProfile(preferredQuality,preferredFps).width} × {cameraProfile(preferredQuality,preferredFps).height} at {cameraProfile(preferredQuality,preferredFps).frameRate} FPS · requested encoder ceiling {(cameraProfile(preferredQuality,preferredFps).maxBitrate/1000000).toFixed(1)} Mbps · {cameraDegradationPreference(videoPriority)}</p>}
             {p.isLocal&&video.capture&&Math.min(video.capture.width,video.capture.height)<cameraProfile(preferredQuality,preferredFps).height&&<p className="text-amber-300">Camera/browser delivered a smaller capture than requested; higher send resolution cannot restore detail absent from the source.</p>}
             {p.isLocal&&video.capture&&<p>Capture-matched bitrate ceiling: {(actualCameraProfile(preferredQuality,video.capture,false,preferredFps).maxBitrate/1000000).toFixed(1)} Mbps</p>}
             {video.ice?.state==='connected'&&<p>{p.isLocal?'Outgoing':'Incoming'} camera route: {video.ice.relayed?'TURN relay':video.ice.candidateType==='host'?'Local/direct':video.ice.candidateType==='srflx'?'NAT/STUN direct':'Other direct'} · {video.ice.protocol.toUpperCase()}{video.ice.relayProtocol?' · relay via '+video.ice.relayProtocol.toUpperCase():''}</p>}
             {video.source?.map((s,i)=><p key={i}>Capture source {i+1}: {s.width&&s.height?`${s.width} × ${s.height}`:'Dimensions unavailable'} · {s.fps==null?'FPS unavailable':Math.round(s.fps)+' FPS'}</p>)}
             {video.capture&&<p>Actual camera capture: <strong>{video.capture.width} × {video.capture.height}</strong>{video.capture.fps? ' · '+Math.round(video.capture.fps)+' FPS':''}</p>}
             {!p.isLocal&&video.publishedDimensions?.width>0&&<p>Sender published: {video.publishedDimensions.width} × {video.publishedDimensions.height}</p>}
             {!p.isLocal&&video.received&&<p>Actual received track: <strong>{video.received.width} × {video.received.height}</strong></p>}
             {p.isLocal&&video.availableOutgoingBitrate!==null&&<p>Estimated available outgoing bandwidth: {(video.availableOutgoingBitrate/1000000).toFixed(2)} Mbps (camera transport; includes other tracks on the same connection).</p>}
             {p.isLocal&&<p>NIME measured video uplink: <strong>{video.measuredUplink?Math.round(video.measuredUplink.bitrate/1000)+' kbps':'Measuring…'}</strong> · {classifyUplink(video.measuredUplink,video.availableOutgoingBitrate).replaceAll('-',' ')}</p>}
             <p>{p.isLocal?'Outgoing':'Incoming'} packets: {video.packets}; video frames {p.isLocal?'encoded':'decoded'}: {video.frames}</p>
             {!p.isLocal&&Number.isFinite(video.playoutDelay)&&<p>Video jitter-buffer delay: {Math.round(video.playoutDelay)} ms</p>}
             {video.layers?.map((layer,i)=><p key={i}>RTP layer {i+1}: {layer.width&&layer.height?`${layer.width} × ${layer.height}`:'Resolution unavailable'} · {layer.fps===null?'FPS unavailable':`${Math.round(layer.fps)} FPS`}{layer.limitation?` · limitation: ${layer.limitation}`:''}{layer.packetsLost!==null?` · lost packets: ${layer.packetsLost}`:''}</p>)}
             {video.quality?.map(({interval,quality},i)=><p key={i}>Quality stream {i+1}: {interval?.bitrate!=null?Math.round(interval.bitrate/1000)+' kbps':'Bitrate unavailable'} · {interval?.loss!=null?(interval.loss*100).toFixed(1)+'% loss':'Loss unavailable'} · {interval?.rtt!=null?Math.round(interval.rtt*1000)+' ms RTT':'RTT unavailable'} · {quality.reason} ({quality.tier})</p>)}
             {p.isLocal&&(()=>{const active=[...new Set((video.hardware||[]).map(h=>h.codec).filter(Boolean))];const advice=adviseCodec(codecCapabilities,active.length===1?active[0]:null);return <p>NIME codec advisory: {advice.candidate?'Consider '+advice.candidate.toUpperCase()+' in an isolated compatibility test at 720p/30 FPS. Remote and server support must be verified first.':advice.status==='retain-current'?'Retain the current codec.':'Insufficient evidence for a codec change.'} No automatic switching.</p>})()}
             <p>NIME {p.isLocal?'encoder':'decoder'} workload: {codecPressure(video.codecMetrics)}.</p>
             {video.codecMetrics?.map((m,i)=><p key={i}>Codec stream {i+1}: {m.fps.toFixed(1)} processed FPS · {m.msPerFrame.toFixed(2)} ms/frame (reported codec processing time).</p>)}
             {video.hardware?.map((h,i)=><p key={i}>Media engine {i+1}: {h.codec||'Codec unavailable'} · {h.implementation||'Implementation not reported'} · {h.powerEfficient===null?'Power efficiency unknown':h.powerEfficient?'Power-efficient path reported':'Non-power-efficient path reported'}{h.limitation?` · ${h.limitation} limitation`:''}</p>)}
             <p>{video.deltaFrames===null?'Measuring new frames…':video.deltaFrames>0?video.deltaFrames+' new frames in the last sample':'No additional frames in the last sample'}</p>
           </div>;
         })()}
       </div>)}
       {errors.length>0&&<div className="rounded-lg border border-amber-700 bg-amber-900/30 p-3"><strong>Recent subscription errors</strong>{errors.map((e,i)=><p key={i} className="mt-2 break-words">{e}</p>)}</div>}
       <p className="text-zinc-400">This panel reports actual LiveKit track and video frame counters. A local camera preview does not prove remote media delivery. If the connection never reaches connected, check ICE routing first.</p>
       <button type="button" className="rounded-lg border border-indigo-500 px-3 py-2 text-indigo-200" onClick={async()=>{
        const report=JSON.stringify(safeCallReport({snapshot,videoStats,remoteVideoHealth,icePath,routeSamples,errors,requestedRoute,transportPolicy,routeAttempt,userAgent:navigator.userAgent,standalone:window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true,network:navigator.connection?.type}),null,2);
        setManualReport('');setCopyStatus('');
        try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(report);setCopyStatus('Diagnostic report copied.');}catch{setManualReport(report);setCopyStatus('Clipboard unavailable. Select and copy the report below.');}
       }}>Copy safe diagnostic report</button>
       {copyStatus&&<p role="status">{copyStatus}</p>}
       {manualReport&&<textarea aria-label="Safe diagnostic report" readOnly rows={8} value={manualReport} onFocus={e=>e.target.select()} className="w-full rounded-lg bg-zinc-900 border border-zinc-700 p-2 text-xs"/>}
     </div>
   </div>}
 </>;
}
