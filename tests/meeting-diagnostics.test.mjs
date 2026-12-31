import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeParticipant,summarizeRoom,explainCameraState,summarizeVideoRtpStats,summarizeICETransport,advanceRemoteVideoHealth,remoteVideoTrackChanged,safeCallReport,videoFeedback,outgoingVideoQualitySample,videoTransportPair} from '../src/meeting-diagnostics.mjs';
const mock=(pubs,isLocal=false)=>({name:isLocal?'Me':'Remote',isLocal,trackPublications:new Map(pubs)});
test('distinguishes remote unpublished from subscription failure',()=>{
 const absent=summarizeParticipant(mock([]));
 assert.equal(absent.cameraState,'not-published');
 const waiting=summarizeParticipant(mock([['cam',{source:'camera',isSubscribed:false,isMuted:false}]]));
 assert.equal(waiting.cameraState,'not-subscribed');
 assert.match(explainCameraState(waiting.cameraState),/subscription/);
});
test('does not confuse camera muted with a disconnected remote video',()=>{
 const muted=summarizeParticipant(mock([['cam',{source:'camera',isMuted:true,isSubscribed:false}]]));
 assert.equal(muted.cameraState,'camera-off');
});
test('reports a subscribed and live camera video track as active',()=>{
 const active=summarizeParticipant(mock([['cam',{source:'camera',isSubscribed:true,track:{mediaStreamTrack:{readyState:'live'}}}]]));
 assert.equal(active.cameraState,'video-active');
 assert.equal(active.cameraSubscribed,true);
 const ended=summarizeParticipant(mock([['cam',{source:'camera',isSubscribed:true,track:{mediaStreamTrack:{readyState:'ended'}}}]]));
 assert.equal(ended.cameraState,'track-ended');
});
test('summarizes remote and local cameras without ICE/IP or token data',()=>{
 const room={state:'connected',localParticipant:mock([['cam',{source:'camera',track:{}}]],true),remoteParticipants:new Map([['r',mock([])]])};
 const report=summarizeRoom(room);
 assert.equal(report.remoteCount,1);
 assert.equal(report.participants.length,2);
 assert.equal(report.participants[0].isLocal,true);
 assert.equal(JSON.stringify(report).includes('token'),false);
});

test('incoming video frame statistics distinguish published tracks from decoded media',()=>{
 const stats=new Map([['v',{type:'inbound-rtp',kind:'video',packetsReceived:250,bytesReceived:150000,framesDecoded:98}],['audio',{type:'inbound-rtp',kind:'audio',packetsReceived:500}]]);
 const result=summarizeVideoRtpStats(stats,false);
 assert.deepEqual(result,{direction:'incoming',streams:1,packets:250,bytes:150000,frames:98});
});
test('video without received RTP frames is still not confirmed viewable',()=>{
 const stats=new Map([['v',{type:'inbound-rtp',kind:'video',packetsReceived:0,bytesReceived:0,framesDecoded:0}]]);
 const result=summarizeVideoRtpStats(stats,false);
 assert.equal(result.frames,0);
 assert.equal(result.packets,0);
});
test('outgoing RTP statistics use frames encoded and exclude non-video tracks',()=>{
 const stats=new Map([['v',{type:'outbound-rtp',kind:'video',packetsSent:40,bytesSent:80000,framesEncoded:35}],['audio',{type:'outbound-rtp',kind:'audio',packetsSent:1000}]]);
 assert.deepEqual(summarizeVideoRtpStats(stats,true),{direction:'outgoing',streams:1,packets:40,bytes:80000,frames:35});
});

test('ICE summary reports selected direct UDP route without candidate IPs',()=>{
 const report=new Map([
  ['transport',{id:'transport',type:'transport',selectedCandidatePairId:'pair'}],
  ['pair',{id:'pair',type:'candidate-pair',state:'succeeded',localCandidateId:'local',remoteCandidateId:'remote'}],
  ['local',{id:'local',type:'local-candidate',candidateType:'srflx',protocol:'udp',address:'203.0.113.99',port:9999}],
  ['remote',{id:'remote',type:'remote-candidate',candidateType:'host',address:'10.1.2.3'}]
 ]);
 const summary=summarizeICETransport(report);
 assert.deepEqual(summary,{state:'connected',candidateType:'srflx',protocol:'udp',relayProtocol:null,relayed:false,remoteCandidateType:'host'});
 assert.doesNotMatch(JSON.stringify(summary),/203\\.0\\.113|10\\.1\\.2|9999/);
});
test('ICE summary recognizes a TCP TURN relay and missing path',()=>{
 const relay=new Map([
  ['pair',{id:'pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local'}],
  ['local',{id:'local',type:'local-candidate',candidateType:'relay',protocol:'tcp'}]
 ]);
 assert.equal(summarizeICETransport(relay).relayed,true);
 assert.equal(summarizeICETransport(new Map()).state,'no-selected-pair');
 assert.equal(summarizeICETransport(null),null);
});

test('remote video health waits for repeated failures before flagging black frames',()=>{
 let state=advanceRemoteVideoHealth(null,{frames:3,packets:100});
 assert.equal(state.status,'warming-up');
 state=advanceRemoteVideoHealth(state,{frames:3,packets:101});
 assert.equal(state.status,'warming-up');
 state=advanceRemoteVideoHealth(state,{frames:3,packets:102});
 assert.equal(state.status,'warming-up');
 state=advanceRemoteVideoHealth(state,{frames:3,packets:103});
 assert.equal(state.status,'decode-stalled');
 state=advanceRemoteVideoHealth(state,{frames:4,packets:104});
 assert.equal(state.status,'receiving');
 assert.equal(state.stalledSamples,0);
});
test('remote RTP loss is distinguished from decoder stall and camera mute',()=>{
 let state=advanceRemoteVideoHealth(null,{frames:4,packets:10});
 for(let n=0;n<3;n++)state=advanceRemoteVideoHealth(state,{frames:4,packets:10});
 assert.equal(state.status,'no-video-packets');
 assert.equal(advanceRemoteVideoHealth(state,{frames:4,packets:10},false).status,'unavailable');
 assert.equal(advanceRemoteVideoHealth(state,null).status,'unavailable');
});

test('remote RTP counter resets after renegotiation do not raise false stalls',()=>{
 let state=advanceRemoteVideoHealth(null,{frames:140,packets:700});
 state=advanceRemoteVideoHealth(state,{frames:0,packets:0});
 assert.equal(state.status,'warming-up');
 assert.equal(state.stalledSamples,0);
 state=advanceRemoteVideoHealth(state,{frames:3,packets:15});
 assert.equal(state.status,'receiving');
});

test('new remote camera track identity resets stalled RTP baseline even with identical counters',()=>{
 const oldTrack={sid:'old'};
 const newTrack={sid:'new'};
 assert.equal(remoteVideoTrackChanged(oldTrack,oldTrack),false);
 assert.equal(remoteVideoTrackChanged(oldTrack,newTrack),true);
 assert.equal(remoteVideoTrackChanged(oldTrack,null),true);
 assert.equal(remoteVideoTrackChanged(null,newTrack),true);
 // A fresh track starts warm-up rather than inheriting the prior track's
 // decode-stalled or no-video-packets state.
 let oldHealth=advanceRemoteVideoHealth(null,{frames:10,packets:20});
 for(let i=0;i<3;i++)oldHealth=advanceRemoteVideoHealth(oldHealth,{frames:10,packets:20});
 assert.equal(oldHealth.status,'no-video-packets');
 const newHealth=advanceRemoteVideoHealth(null,{frames:10,packets:20});
 assert.equal(newHealth.status,'warming-up');
});

test('remote decoder stall retains earlier RTP packet progress when last sample is quiet',()=>{
 let state=advanceRemoteVideoHealth(null,{frames:5,packets:100});
 state=advanceRemoteVideoHealth(state,{frames:5,packets:101});
 state=advanceRemoteVideoHealth(state,{frames:5,packets:101});
 state=advanceRemoteVideoHealth(state,{frames:5,packets:101});
 assert.equal(state.status,'decode-stalled');
 assert.equal(state.packetsProgressed,true);
 state=advanceRemoteVideoHealth(state,{frames:6,packets:102});
 assert.equal(state.status,'receiving');
 assert.equal(state.packetsProgressed,false);
});

test('remote video stall reset clears accumulated packet evidence',()=>{
 let state=advanceRemoteVideoHealth(null,{frames:5,packets:100});
 state=advanceRemoteVideoHealth(state,{frames:5,packets:101});
 state=advanceRemoteVideoHealth(state,{frames:0,packets:0});
 assert.equal(state.status,'warming-up');
 assert.equal(state.packetsProgressed,false);
 for(let i=0;i<3;i++)state=advanceRemoteVideoHealth(state,{frames:0,packets:0});
 assert.equal(state.status,'no-video-packets');
});

 test('legacy mediaType video counts while explicit audio and unknown kinds do not',()=>{
 const report=new Map([['v',{type:'inbound-rtp',mediaType:'video',packetsReceived:12,bytesReceived:300,framesDecoded:4}],['a',{type:'inbound-rtp',kind:'audio',mediaType:'video',packetsReceived:99}],['u',{type:'inbound-rtp',packetsReceived:99}]]);
 assert.deepEqual(summarizeVideoRtpStats(report),{direction:'incoming',streams:1,packets:12,bytes:300,frames:4});
 });

 test('partial video transport evidence cannot establish the publisher route',()=>{
 const report=new Map([
 ['v1',{type:'outbound-rtp',kind:'video',transportId:'t1'}],
 ['v2',{type:'outbound-rtp',kind:'video',transportId:'t2'}],
 ['t1',{type:'transport',selectedCandidatePairId:'p'}],
 ['p',{type:'candidate-pair',state:'succeeded',nominated:true}]
 ]);
 assert.equal(summarizeICETransport(report,'outbound-rtp').state,'no-selected-pair');
 report.set('t2',{type:'transport',selectedCandidatePairId:'p'});
 assert.equal(summarizeICETransport(report,'outbound-rtp').state,'connected');
 report.set('v2',{type:'outbound-rtp',kind:'video'});
 assert.equal(summarizeICETransport(report,'outbound-rtp').state,'no-selected-pair');
 });


test('support export includes Android PWA context but excludes raw identifiers and messages',()=>{
 const key='PRIVATE-SID',secret='private@example.test',ip='192.0.2.1';
 const report=safeCallReport({snapshot:{connectionState:'connecting',remoteCount:1,participants:[{name:secret,participantKey:key,isLocal:false,cameraState:'not-subscribed'}]},videoStats:{[key]:{packets:10,frames:0,arbitrary:ip,hardware:[{codec:'video/H264',implementation:secret}],ice:{state:'connected',candidateType:'relay',address:ip,protocol:'tcp'}}},remoteVideoHealth:{[key]:{status:'no-video-packets'}},errors:[secret+' '+ip],userAgent:'Android 14 '+secret,standalone:true,network:'wifi',routeAttempt:1,routeSamples:[{at:secret,route:'relay',rttMs:[42,ip]}]});
 assert.equal(report.platform,'android');assert.equal(report.displayMode,'standalone');assert.equal(report.network,'wifi');assert.equal(report.connectionState,'connecting');
 assert.equal(report.participants[0].video.packets,10);assert.deepEqual(report.participants[0].video.codecs,['video/h264']);assert.equal(report.participants[0].remoteHealth,'no-video-packets');assert.equal(report.subscriptionErrorCount,1);
 const encoded=JSON.stringify(report);for(const forbidden of [key,secret,ip,'participantKey','implementation','arbitrary'])assert.ok(!encoded.includes(forbidden),forbidden);
 assert.equal(safeCallReport().participants.length,0);
});

test('outgoing receiver feedback rejects unrelated or ambiguous rows',()=>{
 const local={id:'v',remoteId:'peer',kind:'video'};
 const good={id:'peer',type:'remote-inbound-rtp',kind:'video',localId:'v',packetsReceived:10,packetsLost:1,fractionLost:.02,jitter:.01,roundTripTime:.05};
 assert.equal(videoFeedback(new Map([['peer',good]]),local),good);
 assert.equal(videoFeedback(new Map([['peer',{...good,localId:'other'}]]),local),null);
 assert.equal(videoFeedback(new Map([['peer',{...good,kind:'audio'}]]),local),null);
 assert.equal(videoFeedback(new Map([['a',{...good,id:'a'}],['b',{...good,id:'b'}]]),{id:'v'}),null);
 const sample=outgoingVideoQualitySample({...local,bytesSent:5000,packetsSent:200,timestamp:5},good,{currentRoundTripTime:.1});
 assert.equal(sample.packetsReceived,10);assert.equal(sample.packetsLost,1);assert.equal(sample.jitter,.01);assert.equal(sample.rtt,.05);assert.equal(sample.feedbackFraction,.02);
 const unknown=outgoingVideoQualitySample({...local,packetsSent:10},null,{});assert.equal(unknown.packetsReceived,undefined);assert.equal(unknown.packetsLost,undefined);assert.equal(unknown.jitter,undefined);
});
test('partial or conflicting publisher transport evidence is unknown',()=>{
 const entry=(id,type,fields)=>[id,{id,type,...fields}];
 const report=new Map([entry('v1','outbound-rtp',{kind:'video',transportId:'t1'}),entry('v2','outbound-rtp',{kind:'video'}),entry('t1','transport',{selectedCandidatePairId:'p1'}),entry('p1','candidate-pair',{state:'succeeded',nominated:true})]);
 assert.equal(videoTransportPair(report),null);
 report.get('v2').transportId='t2';report.set('t2',{id:'t2',type:'transport',selectedCandidatePairId:'p2'});report.set('p2',{id:'p2',type:'candidate-pair',state:'succeeded',nominated:true});
 assert.equal(videoTransportPair(report),null);
 report.get('v2').transportId='t1';assert.equal(videoTransportPair(report).id,'p1');
});
test('safe diagnostic exports include bounded numeric quality but no raw identifiers',()=>{
 const secret='private-signal',p={isLocal:true,participantKey:'123',cameraState:'publishing'};
 const report=safeCallReport({snapshot:{participants:[p]},videoStats:{123:{quality:[{interval:{bitrate:256000,rtt:.05,jitter:.02,loss:.03,limitation:'cpu',secret}}]}}});
 assert.deepEqual(report.participants[0].video.quality,[{bitrate:256000,rtt:.05,jitter:.02,loss:.03,limitation:'cpu'}]);
 assert.ok(!JSON.stringify(report).includes(secret));
});
