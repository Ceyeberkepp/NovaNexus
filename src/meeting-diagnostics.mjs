// Pure, privacy-preserving snapshot of LiveKit room media state.
// Never collect SDP, IP addresses, ICE passwords, tokens, or identities.
export function summarizeParticipant(participant, cameraSource='camera') {
  const publications=Array.from(participant?.trackPublications?.values?.()||[]);
  const camera=publications.find(p=>p.source===cameraSource);
  const isLocal=!!participant?.isLocal;
  const cameraTrack=camera?.track;
  let cameraState='not-published';
  if(camera?.isMuted)cameraState='camera-off';
  else if(!camera)cameraState='not-published';
  else if(!isLocal && camera?.isSubscribed===false)cameraState='not-subscribed';
  else if(!cameraTrack)cameraState=isLocal?'publishing':'waiting-for-track';
  else if(cameraTrack.mediaStreamTrack?.readyState==='ended')cameraState='track-ended';
  else if(cameraTrack.isMuted)cameraState='camera-off';
  else cameraState='video-active';
  return {
    name:String(participant?.name||participant?.identity||'Participant').slice(0,80),
    participantKey:String(participant?.sid||participant?.identity||''),
    isLocal,
    cameraState,
    cameraPublished:!!camera,
    cameraSubscribed:isLocal?null:camera?.isSubscribed===true,
    cameraMuted:!!camera?.isMuted
  };
}
export function explainCameraState(state) {
  switch(state){
    case 'video-active':return 'Camera track connected';
    case 'camera-off':return 'Camera is off or muted';
    case 'not-subscribed':return 'Waiting for remote video subscription';
    case 'waiting-for-track':return 'Remote video track has not arrived';
    case 'publishing':return 'Camera is starting';
    case 'track-ended':return 'Camera track ended unexpectedly';
    default:return 'No camera track published';
  }
}
export function summarizeRoom(room){
  const local=room?.localParticipant;
  const remote=Array.from(room?.remoteParticipants?.values?.()||[]);
  return {
    connectionState:String(room?.state||'unknown'),
    participants:[...(local?[summarizeParticipant(local)]:[]),...remote.map(p=>summarizeParticipant(p))],
    remoteCount:remote.length
  };
}

export function summarizeVideoRtpStats(report,isLocal=false) {
 if(!report||typeof report.forEach!=='function')return null;
 const direction=isLocal?'outbound-rtp':'inbound-rtp';
 let packets=0,bytes=0,frames=0,streams=0;
 report.forEach(stat=>{
  if(stat.type!==direction || (stat.kind||stat.mediaType)!=='video')return;
  if(stat.isRemote) return;
  streams++;
  packets+=Math.max(0,Number(isLocal?stat.packetsSent:stat.packetsReceived)||0);
  bytes+=Math.max(0,Number(isLocal?stat.bytesSent:stat.bytesReceived)||0);
  frames+=Math.max(0,Number(isLocal?stat.framesEncoded:stat.framesDecoded)||0);
 });
 return streams?{direction:isLocal?'outgoing':'incoming',streams,packets,bytes,frames}:null;
}


// Read only non-identifying ICE transport information. In particular, do not
// report local/remote addresses, ports, SDP or network identifiers.
export function summarizeICETransport(report,direction) {
 if(!report||typeof report.forEach!=='function')return null;
 const stats=new Map();
 report.forEach((entry,key)=>stats.set(entry.id||key,entry));
 let selected=direction?videoTransportPair(report,direction):null;
 if(direction&&!selected)return {state:'no-selected-pair'};
 if(!selected)report.forEach(entry=>{
  if(entry.type==='transport'&&entry.selectedCandidatePairId)selected=stats.get(entry.selectedCandidatePairId)||selected;
 });
 if(!selected)report.forEach(entry=>{
  if(entry.type==='candidate-pair'&&entry.state==='succeeded'&&(entry.nominated||entry.selected))selected=entry;
 });
 if(!selected)return {state:'no-selected-pair'};
 const local=stats.get(selected.localCandidateId);
 const remote=stats.get(selected.remoteCandidateId);
 const type=local?.candidateType;
 const safeType=['host','srflx','prflx','relay'].includes(type)?type:'unknown';
 const protocol=String(local?.protocol||'').toLowerCase();
 return {
  state:selected.state==='succeeded'?'connected':'checking',
  candidateType:safeType,
  protocol:['udp','tcp'].includes(protocol)?protocol:'unknown',
  relayProtocol:['udp','tcp','tls'].includes(local?.relayProtocol)?local.relayProtocol:null,
  relayed:safeType==='relay',
  remoteCandidateType:['host','srflx','prflx','relay'].includes(remote?.candidateType)?remote.candidateType:'unknown'
 };
}


// A remote video track can remain "live" while its RTP media stops arriving
// or decoding. Require three consecutive non-progressing samples (~12 seconds
// at the call-health sampling cadence) before reporting a stall. The first
// sample alone cannot establish whether the camera is stalled.
export function advanceRemoteVideoHealth(previous,stats,active=true) {
 const unavailable={lastFrames:null,lastPackets:null,stalledSamples:0,packetsProgressed:false,status:'unavailable'};
 if(!active||!stats||!Number.isFinite(stats.frames)||!Number.isFinite(stats.packets))return unavailable;
 const frames=Math.max(0,stats.frames);
 const packets=Math.max(0,stats.packets);
 const baseline={lastFrames:frames,lastPackets:packets,stalledSamples:0,packetsProgressed:false,status:'warming-up'};
 if(!previous||previous.lastFrames===null||previous.lastPackets===null)return baseline;
 // RTP counters reset when a stream is replaced or renegotiated.
 if(frames<previous.lastFrames||packets<previous.lastPackets)return baseline;
 if(frames>previous.lastFrames)return {...baseline,status:'receiving'};
 const stalledSamples=(previous.stalledSamples||0)+1;
 // Preserve evidence of arriving packets across the entire stalled interval.
 // The final sample may be quiet even when earlier samples delivered video.
 const packetsProgressed=!!previous.packetsProgressed||packets>previous.lastPackets;
 return {
  lastFrames:frames,lastPackets:packets,stalledSamples,packetsProgressed,
  status:stalledSamples>=3?(packetsProgressed?'decode-stalled':'no-video-packets'):'warming-up'
 };
}

// A newly subscribed camera publication must start a new RTP baseline even
// if its counters happen to match the old track. Do not retain stale stalls.
export function remoteVideoTrackChanged(previousTrack,nextTrack) {
 return previousTrack !== nextTrack;
}

// Report each RTP layer separately; never infer resolution from requested capture.
export function videoQualityLayers(report,isLocal=false){
 const layers=[];
 report?.forEach?.(s=>{
  if(s.type!==(isLocal?'outbound-rtp':'inbound-rtp')||(s.kind||s.mediaType)!=='video'||s.isRemote)return;
  const n=v=>Number.isFinite(v)&&v>=0?v:null;
  layers.push({width:n(s.frameWidth),height:n(s.frameHeight),fps:n(s.framesPerSecond),bytes:n(isLocal?s.bytesSent:s.bytesReceived),timestamp:n(s.timestamp),packetsLost:isLocal?null:n(s.packetsLost),limitation:['none','cpu','bandwidth','other'].includes(s.qualityLimitationReason)?s.qualityLimitationReason:null});
 });
 return layers;
}

// Resolve the candidate pair belonging to the actual video RTP transport.
// In dual-PC mode, a global nominated pair may belong to the opposite direction.
export function videoTransportPair(report,direction='outbound-rtp'){
 const entries=new Map();
 report?.forEach?.((s,k)=>entries.set(s.id||k,s));
 const streams=[...entries.values()].filter(s=>s.type===direction&&(s.kind||s.mediaType)==='video'&&s.active!==false&&!s.isRemote);
 if(!streams.length)return null;
 const ids=new Set(streams.map(s=>s.transportId).filter(Boolean));
 const pairs=[...ids].map(id=>entries.get(entries.get(id)?.selectedCandidatePairId)).filter(p=>p?.type==='candidate-pair'&&p.state==='succeeded');
 // Every active video stream must identify a transport, and every transport
 // must resolve to the same succeeded candidate pair. Partial evidence is ambiguous.
 if(streams.every(s=>s.transportId)&&pairs.length===ids.size&&pairs.length&&pairs.every(p=>p===pairs[0]))return pairs[0];
 if(ids.size)return null;
 const selected=[...entries.values()].filter(s=>s.type==='candidate-pair'&&s.state==='succeeded'&&(s.nominated||s.selected));
 return selected.length===1?selected[0]:null;
}
export function videoFeedback(report,stream){
 const eligible=s=>s?.type==='remote-inbound-rtp'&&(!(s.kind||s.mediaType)||(s.kind||s.mediaType)==='video')&&(!s.localId||s.localId===stream.id);
 const direct=stream.remoteId&&report?.get?.(stream.remoteId);
 if(eligible(direct))return direct;
 const matches=[];
 report?.forEach?.(s=>{if(eligible(s)&&s.localId===stream.id)matches.push(s);});
 return matches.length===1?matches[0]:null;
}
// Remote receiver feedback is distinct from local outbound counters. Never
// substitute local sent packets for remote received packets.
export function outgoingVideoQualitySample(stream,peer,pair){
 const finite=value=>Number.isFinite(value)?value:undefined;
 return {id:stream.id,timestamp:stream.timestamp,bytes:stream.bytesSent,
  packetsReceived:finite(peer?.packetsReceived),packetsLost:finite(peer?.packetsLost),
  feedbackId:peer?.id??stream.remoteId??null,
  rtt:finite(peer?.roundTripTime)??finite(pair?.currentRoundTripTime),
  jitter:finite(peer?.jitter),limitation:stream.qualityLimitationReason,
  feedbackFraction:Number.isFinite(peer?.fractionLost)&&peer.fractionLost>=0&&peer.fractionLost<=1?peer.fractionLost:null};
}


// Support exports have a strict allowlist rather than serializing internal UI
// state, which contains names, participant keys and arbitrary SDK error text.
export function safeCallReport({snapshot,videoStats,remoteVideoHealth,icePath,routeSamples,errors,requestedRoute,transportPolicy,routeAttempt,userAgent='',standalone=false,network}={}){
 const pick=(value,allowed)=>allowed.includes(value)?value:null;
 const numeric=value=>Number.isFinite(value)&&value>=0?value:null;
 const fields=(row,keys)=>Object.fromEntries(keys.map(k=>[k,numeric(row?.[k])]));
 const ice=row=>row?{state:pick(row.state,['connected','checking','no-selected-pair']),candidateType:pick(row.candidateType,['host','srflx','prflx','relay','unknown']),protocol:pick(row.protocol,['udp','tcp','unknown']),relayProtocol:pick(row.relayProtocol,['udp','tcp','tls']),relayed:row.relayed===true}:null;
 const dims=row=>row?fields(row,['width','height','fps']):null;
 const lookup=(rows,key)=>rows&&Object.prototype.hasOwnProperty.call(rows,key)?rows[key]:null;
 const participants=(Array.isArray(snapshot?.participants)?snapshot.participants:[]).slice(0,1001).map((p,i)=>{
  const v=lookup(videoStats,p.participantKey),h=lookup(remoteVideoHealth,p.participantKey);
  return {label:p.isLocal?'local':'remote-'+(i+1),local:p.isLocal===true,cameraState:pick(p.cameraState,['not-published','camera-off','not-subscribed','waiting-for-track','publishing','track-ended','video-active']),cameraPublished:p.cameraPublished===true,cameraSubscribed:p.isLocal?null:p.cameraSubscribed===true,video:v?{...fields(v,['packets','bytes','frames','streams','deltaFrames','availableOutgoingBitrate','playoutDelay']),capture:dims(v.capture),received:dims(v.received),publishedDimensions:dims(v.publishedDimensions),ice:ice(v.ice),quality:(Array.isArray(v.quality)?v.quality:[]).slice(0,12).map(row=>({...fields(row?.interval,['bitrate','rtt','jitter']),loss:Number.isFinite(row?.interval?.loss)&&row.interval.loss>=0&&row.interval.loss<=1?row.interval.loss:null,limitation:pick(row?.interval?.limitation,['cpu','bandwidth'])})),layers:(Array.isArray(v.layers)?v.layers:[]).slice(0,12).map(row=>({...dims(row),packetsLost:numeric(row.packetsLost),limitation:pick(row.limitation,['none','cpu','bandwidth','other'])})),codecs:(Array.isArray(v.hardware)?v.hardware:[]).slice(0,12).map(row=>pick(row.codec?.toLowerCase?.(),['video/h264','video/vp8','video/vp9','video/av1','video/h265'])).filter(Boolean)}:null,remoteHealth:pick(h?.status,['unavailable','warming-up','receiving','decode-stalled','no-video-packets'])};
 });
 return {version:1,platform:/Android/i.test(userAgent)?'android':/iPhone|iPad|iPod/i.test(userAgent)?'apple-mobile':'other',displayMode:standalone?'standalone':'browser',network:pick(network,['wifi','cellular','ethernet','none','unknown','other']),connectionState:pick(snapshot?.connectionState,['connected','connecting','disconnected','reconnecting','signalReconnecting']),requestedRoute:pick(requestedRoute,['auto','relay','relay-only']),transportPolicy:pick(transportPolicy,['all','relay']),routeAttempt:numeric(routeAttempt),remoteCount:numeric(snapshot?.remoteCount),icePath:ice(icePath),participants,routeSamples:(Array.isArray(routeSamples)?routeSamples:[]).slice(-150).map(r=>({route:pick(r.route,['host','srflx','prflx','relay','unknown']),protocol:pick(r.protocol,['udp','tcp','unknown']),relayProtocol:pick(r.relayProtocol,['udp','tcp','tls']),estimatedBps:numeric(r.estimatedBps),videoBps:numeric(r.videoBps),rttMs:(Array.isArray(r.rttMs)?r.rttMs:[]).slice(0,12).map(numeric)})),subscriptionErrorCount:Array.isArray(errors)?errors.length:0};
}
