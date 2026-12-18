import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {runHandshakeKeyLab} from './nime-handshake-key-lab.mjs';
test('local ephemeral peers derive matching directional keys with fresh material',async()=>{
 const opts={roomId:'room',participantId:'guest',crypto:webcrypto};
 const a=await runHandshakeKeyLab(opts),b=await runHandshakeKeyLab(opts);
 assert.deepEqual(a.clientKeys,a.serverKeys);
 assert.notDeepEqual(a.clientKeys.clientKey,a.clientKeys.serverKey);
 assert.notDeepEqual(a.transcriptHash,b.transcriptHash);
 assert.notDeepEqual(a.clientKeys.clientKey,b.clientKeys.clientKey);
 assert.equal(a.authenticated,false);
});
test('invalid identity fails closed',async()=>{
 await assert.rejects(runHandshakeKeyLab({roomId:'',participantId:'guest',crypto:webcrypto}),/identity/i);
});
