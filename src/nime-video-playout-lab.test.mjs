import test from 'node:test';
import assert from 'node:assert/strict';
import {createVideoPlayoutLab} from './nime-video-playout-lab.mjs';
const frame=(mediaMs,...data)=>({mediaMs,payload:Uint8Array.from(data.length?data:[1])});
test('drops late pictures, holds early ones and only commits acknowledged display',()=>{
 const v=createVideoPlayoutLab();
 v.updateAudio({mediaMs:1000,nowMs:0});
 v.enqueue(frame(1100));v.enqueue(frame(800));v.enqueue(frame(1000));
 const one=v.next(0);assert.equal(one.action,'present');assert.equal(one.mediaMs,1000);
 assert.equal(v.report().lateDrops,1);assert.equal(v.report().sync.presented,0);
 assert.equal(v.next(0).reason,'awaiting-display-ack');
 assert.equal(v.acknowledge(one.token+1,true,0),false);
 assert.equal(v.acknowledge(one.token,true,0),true);assert.equal(v.report().sync.presented,1);
 assert.equal(v.next(0).reason,'video-ahead');
 const two=v.next(100);assert.equal(two.mediaMs,1100);
 assert.equal(v.acknowledge(two.token,false,100),true);assert.equal(v.report().displayFailures,1);
 assert.equal(v.report().sync.presented,1);assert.equal(v.report().bytes,0);
});
test('caps bytes and count including in-flight payload, rejects duplicates, owns input',()=>{
 const v=createVideoPlayoutLab({maxFrames:2,maxBytes:4,maxFrameBytes:3});
 const original=frame(0,1,2);assert.equal(v.enqueue(original),true);original.payload[0]=99;
 assert.equal(v.enqueue(frame(0)),false);
 assert.equal(v.enqueue(frame(1,3,4)),true);
 assert.equal(v.enqueue(frame(2)),false);
 v.updateAudio({mediaMs:0,nowMs:0});const a=v.next(0);
 assert.deepEqual([...a.payload],[1,2]);assert.equal(v.report().bytes,4);
 assert.equal(v.enqueue(frame(2)),false);
 v.acknowledge(a.token,true,0);assert.equal(v.enqueue(frame(2)),true);
 assert.equal(v.enqueue(frame(0)),false);
 assert.throws(()=>v.enqueue(frame(3,1,2,3,4)),/Invalid/);
});
test('stale audio holds; reset invalidates in-flight acknowledgement and resets clocks',()=>{
 const v=createVideoPlayoutLab();v.enqueue(frame(300));
 v.updateAudio({mediaMs:0,nowMs:0});
 assert.equal(v.next(300).reason,'audio-clock-unavailable');
 v.updateAudio({mediaMs:300,nowMs:300});const old=v.next(300);
 v.reset();v.enqueue(frame(0));v.updateAudio({mediaMs:0,nowMs:0});const current=v.next(0);
 assert.equal(v.acknowledge(old.token,true,0),false);
 assert.equal(v.acknowledge(current.token,true,0),true);
 assert.throws(()=>v.next(-1),/clock/);
});
test('a renderer transferring payload does not corrupt memory accounting',()=>{
 const v=createVideoPlayoutLab();v.enqueue(frame(0,1,2));v.updateAudio({mediaMs:0,nowMs:0});
 const a=v.next(0);structuredClone(a.payload,{transfer:[a.payload.buffer]});assert.equal(v.acknowledge(a.token,true,0),true);assert.equal(v.report().bytes,0);
});
test('timeout releases counted memory, rejects stale acknowledgement and resumes queue',()=>{
 const v=createVideoPlayoutLab({ackTimeoutMs:30,maxFrames:2,maxBytes:4,maxFrameBytes:2});
 v.updateAudio({mediaMs:0,nowMs:0});v.enqueue(frame(0,1,2));v.enqueue(frame(30,3,4));
 const first=v.next(0);assert.equal(v.next(29).recheckAfterMs,1);
 const second=v.next(30);assert.equal(second.mediaMs,30);
 assert.equal(v.report().displayTimeouts,1);assert.equal(v.report().bytes,2);
 assert.equal(v.acknowledge(first.token,true,30),false);
 assert.equal(v.acknowledge(second.token,true,31),true);assert.equal(v.report().bytes,0);
 assert.equal(v.report().sync.presented,1);
});
test('late acknowledgement expires even if no additional frame is polled',()=>{
 const v=createVideoPlayoutLab({ackTimeoutMs:20});v.updateAudio({mediaMs:0,nowMs:0});v.enqueue(frame(0));
 const first=v.next(0);assert.equal(v.acknowledge(first.token,true,20),false);
 assert.equal(v.report().displayTimeouts,1);assert.equal(v.report().sync.presented,0);assert.equal(v.report().bytes,0);
 assert.throws(()=>v.acknowledge(first.token,true,19),/clock/);
 assert.throws(()=>createVideoPlayoutLab({ackTimeoutMs:0}),/limits/);
});

test('audio discontinuity invalidates pending and queued frames before explicit new timeline reset',()=>{
 const v=createVideoPlayoutLab();v.updateAudio({mediaMs:1000,nowMs:0});
 v.enqueue(frame(1000,1,2));v.enqueue(frame(1020,3,4));const old=v.next(0);
 assert.equal(v.updateAudio({mediaMs:900,nowMs:10}),false);
 assert.equal(v.report().bytes,0);assert.equal(v.report().clockCancelled,2);
 assert.equal(v.acknowledge(old.token,true,11),false);
 assert.equal(v.enqueue(frame(900)),false);
 assert.equal(v.updateAudio({mediaMs:900,nowMs:12}),false);
 assert.equal(v.next(12).reason,'audio-clock-reset-required');
 v.reset();v.updateAudio({mediaMs:0,nowMs:0});v.enqueue(frame(0));const fresh=v.next(0);
 assert.equal(v.acknowledge(old.token,true,0),false);assert.equal(v.acknowledge(fresh.token,true,0),true);
});
test('pausing audio cancels in-flight offer but retains queued frames for resume',()=>{
 const v=createVideoPlayoutLab();v.updateAudio({mediaMs:0,nowMs:0});
 v.enqueue(frame(0));v.enqueue(frame(20));const first=v.next(0);
 assert.equal(v.updateAudio({mediaMs:0,nowMs:5,playing:false}),true);
 assert.equal(v.acknowledge(first.token,true,6),false);assert.equal(v.report().bytes,1);
 assert.equal(v.next(10).reason,'audio-clock-unavailable');
 v.updateAudio({mediaMs:20,nowMs:20});const next=v.next(20);
 assert.equal(next.mediaMs,20);assert.equal(v.acknowledge(next.token,true,20),true);
});
