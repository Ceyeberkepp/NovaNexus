import test from 'node:test';
import assert from 'node:assert/strict';
import {createJitterBuffer} from './nime-jitter-buffer.mjs';
test('reorders packets before their scheduled playout',()=>{
 const b=createJitterBuffer();
 b.push(10,0);b.push(12,20);b.push(11,30);
 assert.equal(b.push(11,35),false);
 assert.deepEqual(b.drain(100).filter(e=>e.kind==='packet').map(e=>e.sequence),[10,11,12]);
 assert.equal(b.report().duplicate,1);
});
test('missing slots request concealment and late packets are rejected',()=>{
 const b=createJitterBuffer();
 b.push(1,0);b.push(3,40);
 const events=b.drain(100);
 assert.deepEqual(events.map(e=>e.kind),['packet','missing','packet']);
 assert.equal(b.push(2,101),false);assert.equal(b.report().late,1);
});
test('bounds sequence jumps and catch-up work',()=>{
 const b=createJitterBuffer();
 b.push(1,0);assert.equal(b.push(10000,1),false);
 assert.equal(b.drain(100000).length,64);
 assert.equal(b.report().rejected,1);
 assert.throws(()=>b.drain(10),/clock/);
});
test('sustained arrival variation increases bounded target delay',()=>{
 const b=createJitterBuffer({initialDelay:40});
 for(let i=0;i<20;i++){b.push(i,i*70);b.drain(i*70);}
 assert.ok(b.report().targetDelayMs>40);
 assert.ok(b.report().targetDelayMs<=200);
 assert.ok(b.report().delayAdjustments>0);
});
