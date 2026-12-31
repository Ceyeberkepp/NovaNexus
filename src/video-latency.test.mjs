import test from 'node:test';import assert from 'node:assert/strict';import {videoLatencyInterval,videoLatencyStep,videoLatencySampleDue,activeVideoLatencyTier} from './video-latency.mjs';
test('interval average delay',()=>assert.equal(videoLatencyInterval({v:{t:1,delay:1,count:10}},{v:{t:5001,delay:4,count:20}}),300));
test('missing and reset counters are unknown',()=>{assert.equal(videoLatencyInterval(null,{}),null);assert.equal(videoLatencyInterval({v:{t:1,delay:2,count:5}},{v:{t:5001,delay:1,count:2}}),null);});
test('bounded receive trial recovers even with missing stats',()=>{let s=null;for(let i=1;i<=3;i++)s=videoLatencyStep(s,300,i*5000);assert.equal(s.tier,1);s=videoLatencyStep(s,null,46000);assert.equal(s.tier,2);assert.equal(videoLatencyStep(s,300,51000).tier,2);});

test('rapid speaker events do not create extra samples or erase a bounded trial',()=>{
 assert.equal(videoLatencySampleDue(undefined,10),true);
 assert.equal(videoLatencySampleDue(1000,1001),false);
 assert.equal(videoLatencySampleDue(1000,5000),true);
 let state=null;for(let i=1;i<=3;i++)state=videoLatencyStep(state,300,5000*i,2);
 assert.equal(activeVideoLatencyTier(state,16000,2),1);
 assert.equal(activeVideoLatencyTier(state,17000,1),1);
 assert.equal(activeVideoLatencyTier(state,18000,2),1);
 assert.equal(activeVideoLatencyTier(state,45000,2),2);
});
