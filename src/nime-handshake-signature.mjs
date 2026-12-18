// Lab primitive: caller must resolve the verification key from a trusted
// identity binding. Never trust a public key supplied by the handshake itself.
const enc=new TextEncoder();
function signedMessage(role,transcriptHash){
 if(!['client','server'].includes(role)||!(transcriptHash instanceof Uint8Array)||transcriptHash.length!==32)throw Error('Invalid transcript binding');
 const context=enc.encode('NIME/1/handshake-signature/'+role+'\0');
 const out=new Uint8Array(context.length+32);
 out.set(context);out.set(transcriptHash,context.length);return out;
}
function keyValid(key,type,usage){
 return key?.type===type&&key.algorithm?.name==='ECDSA'&&key.algorithm.namedCurve==='P-256'&&key.usages?.includes(usage);
}
export async function signHandshake({privateKey,role,transcriptHash,crypto=globalThis.crypto}={}){
 if(!crypto?.subtle||!keyValid(privateKey,'private','sign'))throw Error('Invalid signing key');
 const message=signedMessage(role,transcriptHash);
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,message));
 if(signature.length!==64)throw Error('Unexpected signature encoding');
 return signature;
}
export async function verifyHandshakeSignature({trustedPublicKey,role,transcriptHash,signature,crypto=globalThis.crypto}={}){
 if(!crypto?.subtle||!keyValid(trustedPublicKey,'public','verify')||!(signature instanceof Uint8Array)||signature.length!==64)return false;
 try{return await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},trustedPublicKey,signature.slice(),signedMessage(role,transcriptHash));}
 catch{return false;}
}
