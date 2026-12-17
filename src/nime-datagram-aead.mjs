// Laboratory primitive. Never reuse a key/prefix pair across sender instances.
export async function createDatagramCipher({rawKey,prefix,crypto=globalThis.crypto}={}){
 if(!(rawKey instanceof Uint8Array)||rawKey.length!==32||!(prefix instanceof Uint8Array)||prefix.length!==8||!crypto?.subtle)throw Error('Invalid cipher parameters');
 const key=await crypto.subtle.importKey('raw',rawKey,'AES-GCM',false,['encrypt','decrypt']);
 const salt=prefix.slice();let last=-1;
 const valid=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
 function nonce(n){const a=new Uint8Array(12);a.set(salt);new DataView(a.buffer).setUint32(8,n);return a;}
 function aad(n){const a=new Uint8Array(8);a.set([78,73,77,1]);new DataView(a.buffer).setUint32(4,n);return a;}
 async function seal(n,plain){
  if(!valid(n)||n<=last||!(plain instanceof Uint8Array)||plain.length<1||plain.length>1180)throw Error('Invalid send sequence or payload');
  last=n;
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce(n),additionalData:aad(n),tagLength:128},key,plain);
  const out=new Uint8Array(4+encrypted.byteLength);new DataView(out.buffer).setUint32(0,n);out.set(new Uint8Array(encrypted),4);return out;
 }
 async function open(envelope){
  if(!(envelope instanceof Uint8Array)||envelope.length<21||envelope.length>1200)throw Error('Invalid envelope');
  const n=new DataView(envelope.buffer,envelope.byteOffset,envelope.byteLength).getUint32(0);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce(n),additionalData:aad(n),tagLength:128},key,envelope.slice(4));
  return {sequence:n,plain:new Uint8Array(plain)};
 }
 return {seal,open};
}
