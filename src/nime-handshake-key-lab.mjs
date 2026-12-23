import {createEphemeralAgreement} from './nime-ephemeral-key-agreement.mjs';
import {hashHandshakeTranscript} from './nime-handshake-transcript.mjs';
import {deriveSessionKeys} from './nime-session-key-derivation.mjs';

// In-process handshake demonstration only; neither endpoint is authenticated.
export async function runHandshakeKeyLab({roomId,participantId,crypto=globalThis.crypto}={}){
 if(!crypto?.subtle||typeof crypto.getRandomValues!=='function')throw Error('Crypto unavailable');
 const [client,server]=await Promise.all([createEphemeralAgreement({crypto}),createEphemeralAgreement({crypto})]);
 const fields={roomId,participantId,clientPublic:client.publicKey,serverPublic:server.publicKey,
  clientNonce:crypto.getRandomValues(new Uint8Array(32)),serverNonce:crypto.getRandomValues(new Uint8Array(32)),crypto};
 const transcriptHash=await hashHandshakeTranscript(fields);
 // Derive sequentially so any successfully obtained secret is cleared on failure.
 let clientSecret,serverSecret;
 try{
  clientSecret=await client.derive(fields.serverPublic);
  serverSecret=await server.derive(fields.clientPublic);
  const clientKeys=await deriveSessionKeys({secret:clientSecret,transcriptHash,crypto});
  const serverKeys=await deriveSessionKeys({secret:serverSecret,transcriptHash,crypto});
  return {transcriptHash,clientKeys,serverKeys,authenticated:false};
 }finally{clientSecret?.fill(0);serverSecret?.fill(0);}
}
