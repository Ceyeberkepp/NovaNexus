import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';import {createDatagramCipher} from './nime-datagram-aead.mjs';
test('round trip, tamper rejection and nonce reuse prevention',async()=>{
 const c=await createDatagramCipher({rawKey:new Uint8Array(32),prefix:new Uint8Array(8),crypto:webcrypto});
 const e=await c.seal(1,new Uint8Array([1,2,3]));assert.deepEqual((await c.open(e)).plain,new Uint8Array([1,2,3]));
 await assert.rejects(c.seal(1,new Uint8Array([1])));e[e.length-1]^=1;await assert.rejects(c.open(e));
});
