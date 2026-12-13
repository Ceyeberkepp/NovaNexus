import test from 'node:test';
import assert from 'node:assert/strict';
import {bandwidthStep,uplinkSample,useSharedPeerConnection,captureTier,captureReliefStep} from './mobile-bandwidth.mjs';
test('sustained congestion downshifts, sustained recovery upgrades',()=>{
 let s=null;for(let i=0;i<3;i++)s=bandwidthStep(s,{bps:500000,limited:true,rtt:.1});assert.equal(s.height,720);
 for(let i=0;i<3;i++)s=bandwidthStep(s,{bps:500000,limited:true,rtt:.1});assert.equal(s.height,360);
 for(let i=0;i<8;i++)s=bandwidthStep(s,{bps:3000000,limited:false,rtt:.1});assert.equal(s.height,720);
 for(let i=0;i<8;i++)s=bandwidthStep(s,{bps:3000000,limited:false,rtt:.1});assert.equal(s.height,1080);
});
test('unknown data never upgrades',()=>{assert.equal(bandwidthStep({height:360,bad:0,good:7},null).height,360);assert.equal(uplinkSample(new Map()),null);});

test('connection isolation is explicit and reversible',()=>{assert.equal(useSharedPeerConnection('auto',true),true);assert.equal(useSharedPeerConnection('separate',true),false);assert.equal(useSharedPeerConnection('shared',true),true);assert.equal(useSharedPeerConnection(undefined,false),true);});

test('selects publisher transport instead of unrelated nominated pair',()=>{
 const report=new Map(Object.entries({v:{id:'v',type:'outbound-rtp',kind:'video',transportId:'tx',qualityLimitationReason:'bandwidth'},tx:{id:'tx',type:'transport',selectedCandidatePairId:'up'},up:{id:'up',type:'candidate-pair',state:'succeeded',nominated:true,availableOutgoingBitrate:550000,currentRoundTripTime:.052},down:{id:'down',type:'candidate-pair',state:'succeeded',nominated:true,availableOutgoingBitrate:9000000}}));
 assert.equal(uplinkSample(report).bps,550000);
 report.delete('tx');assert.equal(uplinkSample(report),null);
});
test('recovery does not require full-HD headroom before leaving low capture',()=>{let s={height:360,bad:0,good:0};for(let i=0;i<8;i++)s=bandwidthStep(s,{bps:1000000,limited:false,rtt:.052});assert.equal(s.height,720);});

test('CPU limitation never triggers a bandwidth upgrade',()=>{let s={height:360,bad:0,good:0};for(let i=0;i<12;i++)s=bandwidthStep(s,{bps:4000000,limited:false,limitation:'cpu',rtt:.03});assert.equal(s.height,360);});
test('actual camera capture tier handles portrait and unsupported dimensions',()=>{assert.equal(captureTier({width:540,height:960}),720);assert.equal(captureTier({width:1080,height:1920}),1080);assert.equal(captureTier({}),null);});

test('network limitation never reduces physical camera capture',()=>{let state=null;for(let i=0;i<30;i++){const r=captureReliefStep(state,{limitation:'bandwidth',bps:550000,rtt:.052},i*5000);assert.equal(r.action,null);state=r.state;}});
test('CPU relief expires even if feedback disappears',()=>{let state=null;for(let i=0;i<3;i++){const r=captureReliefStep(state,{limitation:'cpu',rtt:.05},i*5000);state=r.state;if(i===2)assert.equal(r.action,'relieve');}const r=captureReliefStep(state,null,40000);assert.equal(r.action,'restore');assert.equal(captureReliefStep(r.state,{limitation:'cpu',rtt:.05},45000).action,null);});


test('partial or ambiguous publisher transport evidence cannot drive adaptation',()=>{
 const report=new Map(Object.entries({
  v:{id:'v',type:'outbound-rtp',kind:'video',transportId:'tx',qualityLimitationReason:'none'},
  w:{id:'w',type:'outbound-rtp',kind:'video',transportId:'missing',qualityLimitationReason:'none'},
  tx:{id:'tx',type:'transport',selectedCandidatePairId:'up'},
  up:{id:'up',type:'candidate-pair',state:'succeeded',availableOutgoingBitrate:4000000,currentRoundTripTime:.05}
 }));
 assert.equal(uplinkSample(report),null);
 delete report.get('w').transportId;
 assert.equal(uplinkSample(report),null);
 report.get('w').transportId='tx';
 assert.equal(uplinkSample(report).bps,4000000);
});
