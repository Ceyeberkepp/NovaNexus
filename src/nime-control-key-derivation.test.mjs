import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {deriveControlKeys} from './nime-control-key-derivation.mjs';
import {deriveSessionKeys} from './nime-session-key-derivation.mjs';
test('control keys and nonces are distinct from media and opposite direction',async()=>{
 const input={secret:new Uint8Array(32).fill(4),transcriptHash:new Uint8Array(32).fill(1),crypto:webcrypto};
 const control=await deriveControlKeys(input),media=await deriveSessionKeys(input);
 assert.equal(control.clientKey.length,32);assert.equal(control.clientPrefix.length,8);
 assert.equal(new Set([control.clientKey,control.serverKey,media.clientKey,media.serverKey].map(x=>Buffer.from(x).toString('hex'))).size,4);
 assert.equal(new Set([control.clientPrefix,control.serverPrefix,media.clientPrefix,media.serverPrefix].map(x=>Buffer.from(x).toString('hex'))).size,4);
 assert.deepEqual(await deriveControlKeys(input),control);
 assert.notDeepEqual((await deriveControlKeys({...input,transcriptHash:new Uint8Array(32)})).clientKey,control.clientKey);
});
test('reject invalid secret and transcript sizes',async()=>{
 await assert.rejects(deriveControlKeys({secret:new Uint8Array(31),transcriptHash:new Uint8Array(32),crypto:webcrypto}));
 await assert.rejects(deriveControlKeys({secret:new Uint8Array(32),transcriptHash:new Uint8Array(31),crypto:webcrypto}));
});
