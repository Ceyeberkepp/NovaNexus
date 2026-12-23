// Lab only: shared secret and transcript must come from an authenticated handshake.
export async function deriveSessionKeys({secret,transcriptHash,crypto=globalThis.crypto}={}){
 if(!(secret instanceof Uint8Array)||secret.length!==32||!(transcriptHash instanceof Uint8Array)||transcriptHash.length!==32||!crypto?.subtle)throw Error('Invalid session material');
 const base=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits']);
 async function derive(label,bits){return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:transcriptHash,info:new TextEncoder().encode('NIME/1/'+label)},base,bits));}
 const [clientKey,serverKey,clientPrefix,serverPrefix]=await Promise.all([derive('client/key',256),derive('server/key',256),derive('client/nonce',64),derive('server/nonce',64)]);
 return {clientKey,serverKey,clientPrefix,serverPrefix};
}
