import test from 'node:test';
import assert from 'node:assert/strict';
import {createRetransmissionCache} from './nime-retransmission.mjs';
test('retransmits exact cached bytes at most twice',()=>{
 const c=createRetransmissionCache();const p=new Uint8Array([1,2]);assert.ok(c.store(1,p,0));p[0]=9;assert.deepEqual(c.recover(1,1),new Uint8Array([1,2]));assert.ok(c.recover(1,2));assert.equal(c.recover(1,3),null);
});
test('expiry and capacity bound memory',()=>{
 const c=createRetransmissionCache({maxPackets:1,ttlMs:100});c.store(1,new Uint8Array([1]),0);c.store(2,new Uint8Array([2]),1);assert.equal(c.recover(1,2),null);assert.equal(c.recover(2,101),null);assert.equal(c.report().bytes,0);
});
