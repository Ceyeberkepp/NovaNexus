import test from 'node:test';
import assert from 'node:assert/strict';
import {runUdpFrameLab} from './nime-udp-frame-lab.mjs';
test('reconstructs reordered media frame over localhost UDP',async()=>{
 const data=Uint8Array.from({length:5000},(_,i)=>i%251);
 const r=await runUdpFrameLab({data,reverse:true});
 assert.equal(r.status,'complete');assert.deepEqual(r.frame.data,data);
 assert.equal(r.sent,5);assert.equal(r.received,5);assert.equal(r.reassembly.bufferedBytes,0);
});
test('rejects frames beyond bounded lab capacity',async()=>{await assert.rejects(runUdpFrameLab({data:new Uint8Array(1172*64+1)}));});
