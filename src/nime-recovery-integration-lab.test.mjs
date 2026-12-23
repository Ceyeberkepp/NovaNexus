import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryIntegrationLab} from './nime-recovery-integration-lab.mjs';
function packet(sequence){const d=new Uint8Array(21).fill(7);new DataView(d.buffer).setUint32(0,sequence);return d;}
test('recover a missing protected datagram exactly once after receipt',()=>{
 const r=createRecoveryIntegrationLab(),original=packet(1);
 for(let i=0;i<3;i++)assert.equal(r.sent(i,packet(i),0),true);
 assert.equal(r.received(0,1),true);assert.equal(r.received(2,2),true);
 assert.deepEqual(r.recover(31),[]);
 const [retry]=r.recover(32);assert.deepEqual(retry.bytes,original);assert.equal(retry.sequence,1);
 retry.bytes.fill(0);assert.equal(r.received(1,33),true);
 assert.deepEqual(r.recover(100),[]);assert.equal(r.report().feedback.missing,0);
});
test('recovery remains bounded and rejects mismatched or repeated sends',()=>{
 const r=createRecoveryIntegrationLab({ttlMs:100});
 assert.equal(r.sent(0,packet(1),0),false);
 for(let i=0;i<3;i++)assert.equal(r.sent(i,packet(i),0),true);
 assert.equal(r.sent(2,packet(2),0),false);
 r.received(0,1);r.received(2,2);
 assert.equal(r.recover(32).length,1);assert.equal(r.recover(62).length,1);
 assert.deepEqual(r.recover(92),[]);assert.deepEqual(r.recover(100),[]);
 assert.equal(r.report().cache.packets,0);
 assert.throws(()=>r.recover(99),/clock/i);
});
