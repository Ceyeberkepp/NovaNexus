import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraPublishBitrate,receiverCounters,receiverInterval,receiverQualityStep} from './media-quality.mjs';
const report=(id,packets,frames,lost=0,jitter=.02)=>new Map([[id,{id,type:'inbound-rtp',kind:'video',packetsReceived:packets,framesDecoded:frames,packetsLost:lost,jitter}]]);
test('matching stream counters distinguish stalls and RTP stream replacement',()=>{
 const a=receiverCounters(report('a',100,20)),b=receiverCounters(report('a',200,20));
 assert.deepEqual(receiverInterval(a,b),{packets:100,frames:0,loss:0,jitter:.02});
 assert.equal(receiverInterval(a,receiverCounters(report('b',200,20))),null);
});
test('receiver lowers quality after repeated failures and promotes on healthy intervals',()=>{
 const bad={frames:0,packets:100,loss:0,jitter:.02},good={frames:30,packets:100,loss:0,jitter:.02};
 let s={tier:2,good:0,bad:0};
 s=receiverQualityStep(s,bad);assert.equal(s.tier,2);
 s=receiverQualityStep(s,bad);assert.equal(s.tier,1);
 for(let i=0;i<5;i++)s=receiverQualityStep(s,good);
 assert.equal(s.tier,2);
 assert.equal(receiverQualityStep(s,null,1).tier,1);
});
test('missing measurements do not promote a video stream',()=>{
 let s={tier:1,good:0,bad:0};
 for(let i=0;i<10;i++)s=receiverQualityStep(s,{frames:30,packets:100,loss:null,jitter:null});
 assert.equal(s.tier,1);
 assert.equal(cameraPublishBitrate('1080p'),4500000);
});
