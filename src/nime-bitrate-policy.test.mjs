import test from 'node:test';
import assert from 'node:assert/strict';
import {initialBitrateState,stepBitrate} from './nime-bitrate-policy.mjs';
const sample=(atMs,extra={})=>({atMs,path:'direct',availableBps:5000000,sentBps:2200000,rttMs:40,loss:0.002,frames:120,bandwidthLimited:false,cpuLimited:false,...extra});
test('sustained congestion reduces cautiously and reserves audio',()=>{
 let s=initialBitrateState();
 for(let i=0;i<3;i++)s=stepBitrate(s,sample(i*4000,{availableBps:1000000,loss:0.07}));
 assert.equal(s.target,672000);assert.equal(s.reason,'reduce');
});
test('recovery is slower than reduction',()=>{
 let s=initialBitrateState(1000000);
 for(let i=0;i<5;i++)s=stepBitrate(s,sample(i*4000));
 assert.equal(s.target,1000000);
 s=stepBitrate(s,sample(20000));assert.equal(s.target,1100000);
});
test('missing data, CPU bottleneck and route change do not raise target',()=>{
 let s=initialBitrateState();
 s=stepBitrate(s,sample(0));
 s=stepBitrate(s,sample(4000,{availableBps:null}));assert.equal(s.reason,'insufficient-evidence');
 s=stepBitrate(s,sample(8000,{cpuLimited:true}));assert.equal(s.reason,'cpu-limited-hold');
 s=stepBitrate(s,sample(12000,{path:'relay'}));assert.equal(s.reason,'new-window');assert.equal(s.target,2500000);
});
test('floor is explicit, not evidence of enough bandwidth for video',()=>{
 let s=initialBitrateState(200000);
 for(let i=0;i<3;i++)s=stepBitrate(s,sample(i*4000,{availableBps:100000,bandwidthLimited:true}));
 assert.equal(s.target,150000);assert.equal(s.reason,'below-video-floor');
});
