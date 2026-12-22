import test from 'node:test';
import assert from 'node:assert/strict';
import {createPcmPlayoutLab} from './nime-pcm-playout-lab.mjs';
const pcm=(v,channels=1)=>new Float32Array(960*channels).fill(v);

test('out-of-order arrivals are played in sequence and queued samples are copied',()=>{
 const lab=createPcmPlayoutLab({initialDelay:60});
 const first=pcm(.25);
 assert.equal(lab.push(10,first,0),true);first.fill(.99);
 assert.equal(lab.push(12,pcm(.5),20),true);
 assert.equal(lab.push(11,pcm(.4),30),true);
 assert.equal(lab.push(11,pcm(.9),31),false);
 const output=lab.drain(100);
 assert.deepEqual(output.map(x=>x.sequence),[10,11,12]);
 assert.equal(output[0].pcm[100],.25);
 assert.equal(output[2].pcm[100],.5);
 assert.equal(lab.report().queuedPayloads,0);
 assert.equal(lab.report().timing.duplicate,1);
});
test('missing frames produce PCM concealment and late frames cannot replace playback',()=>{
 const lab=createPcmPlayoutLab({initialDelay:60});
 lab.push(0,pcm(.8),0);
 const output=lab.drain(140);
 assert.deepEqual(output.map(x=>x.kind),['packet','missing','missing','missing','missing']);
 assert.ok(output[1].pcm[500]>output[2].pcm[500]);
 assert.ok(output[4].pcm.every(v=>v===0));
 assert.equal(lab.push(1,pcm(.3),141),false);
 assert.equal(lab.report().samplesPerChannel,4800);
 assert.equal(lab.report().timing.late,1);
});
test('stereo geometry is bounded, invalid input rejected and reset clears state',()=>{
 const lab=createPcmPlayoutLab({channels:2});
 assert.equal(lab.push(0,pcm(.4),0),false);
 const frame=pcm(.5,2);frame.fill(-.5,960);
 lab.push(0,frame,0);
 for(let i=1;i<100;i++)lab.push(i,frame,0);
 assert.ok(lab.report().queuedPayloads<=65);
 const items=lab.drain(60);
 for(const item of items)assert.equal(item.pcm.length,1920);
 lab.reset();assert.equal(lab.report().queuedPayloads,0);
 assert.equal(lab.report().slots,0);
 assert.equal(lab.drain(0).length,0);
});
