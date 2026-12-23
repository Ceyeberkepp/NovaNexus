export async function createEphemeralAgreement({crypto=globalThis.crypto}={}){
 if(!crypto?.subtle)throw Error('Crypto unavailable');
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
 const publicBytes=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 let used=false;
 async function derive(peer){
  if(used||!(peer instanceof Uint8Array)||peer.length!==65||peer[0]!==4||peer.every((b,i)=>b===publicBytes[i]))throw Error('Invalid peer or exhausted agreement');
  used=true;
  const key=await crypto.subtle.importKey('raw',peer,{name:'ECDH',namedCurve:'P-256'},false,[]);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:key},pair.privateKey,256));
 }
 return {publicKey:publicBytes.slice(),derive};
}
