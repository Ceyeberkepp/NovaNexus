import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {hashHandshakeTranscript} from './nime-handshake-transcript.mjs';
import {createEphemeralAgreement} from './nime-ephemeral-key-agreement.mjs';
import {signHandshake,verifyHandshakeSignature} from './nime-handshake-signature.mjs';
const pair=()=>webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
test('signature validates the role and transcript with a trusted identity key',async()=>{
 const [identity,other,client,server]=await Promise.all([pair(),pair(),createEphemeralAgreement({crypto:webcrypto}),createEphemeralAgreement({crypto:webcrypto})]);
 const fields={roomId:'room',participantId:'alice',clientPublic:client.publicKey,serverPublic:server.publicKey,clientNonce:new Uint8Array(32).fill(1),serverNonce:new Uint8Array(32).fill(2),crypto:webcrypto};
 const transcriptHash=await hashHandshakeTranscript(fields);
 const signature=await signHandshake({privateKey:identity.privateKey,role:'client',transcriptHash,crypto:webcrypto});
 const input={trustedPublicKey:identity.publicKey,role:'client',transcriptHash,signature,crypto:webcrypto};
 assert.equal(await verifyHandshakeSignature(input),true);
 assert.equal(await verifyHandshakeSignature({...input,role:'server'}),false);
 assert.equal(await verifyHandshakeSignature({...input,trustedPublicKey:other.publicKey}),false);
 assert.equal(await verifyHandshakeSignature({...input,transcriptHash:await hashHandshakeTranscript({...fields,participantId:'bob'})}),false);
 const tampered=signature.slice();tampered[0]^=1;
 assert.equal(await verifyHandshakeSignature({...input,signature:tampered}),false);
});
test('malformed signature and mismatched key usages fail closed',async()=>{
 const identity=await pair(),transcriptHash=new Uint8Array(32);
 await assert.rejects(signHandshake({privateKey:identity.publicKey,role:'client',transcriptHash,crypto:webcrypto}));
 assert.equal(await verifyHandshakeSignature({trustedPublicKey:identity.publicKey,role:'client',transcriptHash,signature:new Uint8Array(63),crypto:webcrypto}),false);
});
