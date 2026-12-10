import test from 'node:test';
import assert from 'node:assert/strict';
import {bandwidthStep,uplinkSample,useSharedPeerConnection} from './mobile-bandwidth.mjs';
test('sustained congestion downshifts, sustained recovery upgrades',()=>{
 let s=null;for(let i=0;i<3;i++)s=bandwidthStep(s,{bps:500000,limited:true,rtt:.1});assert.equal(s.height,720);
 for(let i=0;i<3;i++)s=bandwidthStep(s,{bps:500000,limited:true,rtt:.1});assert.equal(s.height,360);
 for(let i=0;i<8;i++)s=bandwidthStep(s,{bps:3000000,limited:false,rtt:.1});assert.equal(s.height,720);
 for(let i=0;i<8;i++)s=bandwidthStep(s,{bps:3000000,limited:false,rtt:.1});assert.equal(s.height,1080);
});
test('unknown data never upgrades',()=>{assert.equal(bandwidthStep({height:360,bad:0,good:7},null).height,360);assert.equal(uplinkSample(new Map()),null);});

test('connection isolation is explicit and reversible',()=>{assert.equal(useSharedPeerConnection('auto',true),true);assert.equal(useSharedPeerConnection('separate',true),false);assert.equal(useSharedPeerConnection('shared',true),true);assert.equal(useSharedPeerConnection(undefined,false),true);});
