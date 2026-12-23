// Experimental HKDF domain separation for control traffic. The shared secret
// and transcript hash must come from an independently authenticated handshake.
export async function deriveControlKeys({secret,transcriptHash,crypto=globalThis.crypto}={}){
 if(!(secret instanceof Uint8Array)||secret.length!==32||!(transcriptHash instanceof Uint8Array)||transcriptHash.length!==32||!crypto?.subtle)throw Error('Invalid session material');
 const salt=transcriptHash.slice(),base=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits']);
 const derive=async(label,bits)=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info:new TextEncoder().encode('NIME/1/control/'+label)},base,bits));
 const [clientKey,serverKey,clientPrefix,serverPrefix]=await Promise.all([derive('client/key',256),derive('server/key',256),derive('client/nonce',64),derive('server/nonce',64)]);
 return {clientKey,serverKey,clientPrefix,serverPrefix};
}
