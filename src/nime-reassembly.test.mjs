import test from 'node:test';
import assert from 'node:assert/strict';
import {packetizeFrame,MAX_PAYLOAD_BYTES} from './nime-packet.mjs';
import {createFrameReassembler} from './nime-reassembly.mjs';
const frame=(extra={})=>packetizeFrame({streamId:1,frameId:1,sequence:20,timestamp:90000,kind:'video',keyFrame:true,data:Uint8Array.from({length:MAX_PAYLOAD_BYTES*2+5},(_,i)=>i%251),...extra});
test('out of order fragments reconstruct exactly and duplicates are ignored',()=>{
 const p=frame(),b=createFrameReassembler();
 assert.equal(b.push(p[2],0).status,'pending');
 assert.equal(b.push(p[2],1).status,'duplicate');
 assert.equal(b.push(p[0],2).status,'pending');
 const result=b.push(p[1],3);
 assert.equal(result.status,'complete');
 assert.deepEqual(result.frame.data,Uint8Array.from({length:MAX_PAYLOAD_BYTES*2+5},(_,i)=>i%251));
 assert.equal(result.frame.keyFrame,true);
 assert.equal(b.push(p[0],4).status,'duplicate');
 assert.equal(b.report().bufferedBytes,0);
});
test('expiry releases capacity and prevents immediate stale frame resurrection',()=>{
 const b=createFrameReassembler({ttlMs:100});const p=frame();
 b.push(p[0],0);b.expire(100);
 assert.equal(b.report().expired,1);assert.equal(b.report().bufferedBytes,0);
 assert.equal(b.push(p[1],101).status,'duplicate');
 assert.throws(()=>b.expire(99),/clock/);
});
test('metadata and conflicting duplicate payloads invalidate frame',()=>{
 const p=frame(),q=frame({timestamp:90001}),b=createFrameReassembler();
 b.push(p[0],0);assert.equal(b.push(q[1],1).status,'conflict');
 assert.equal(b.report().bufferedBytes,0);
 const c=createFrameReassembler();c.push(p[0],0);
 const changed=p[0].slice();changed[changed.length-1]^=1;
 assert.equal(c.push(changed,1).status,'conflict');
});
test('frame and byte caps apply before storing untrusted input',()=>{
 const b=createFrameReassembler({maxFrames:1,maxBytes:MAX_PAYLOAD_BYTES});
 const p=frame();b.push(p[0],0);
 assert.equal(b.push(frame({frameId:2})[0],1).status,'capacity');
 assert.equal(b.push(p[1],2).status,'capacity');
 assert.equal(b.report().bufferedBytes,0);
 assert.equal(b.push(new Uint8Array(2),3).status,'rejected');
});
