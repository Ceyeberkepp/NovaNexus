// Requires independently authenticated transcript and fresh directional confirmation keys.
export async function createKeyConfirmation({key,crypto=globalThis.crypto}={}){
 if(!(key instanceof Uint8Array)||key.length!==32||!crypto?.subtle)throw Error('Invalid confirmation key');
 const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 function message(role,hash){if(!['client','server'].includes(role)||!(hash instanceof Uint8Array)||hash.length!==32)throw Error('Invalid confirmation input');const label=new TextEncoder().encode('NIME/1/confirm/'+role+'/');const m=new Uint8Array(label.length+32);m.set(label);m.set(hash,label.length);return m;}
 return {sign:async(role,hash)=>new Uint8Array(await crypto.subtle.sign('HMAC',k,message(role,hash))),verify:async(role,hash,tag)=>tag instanceof Uint8Array&&tag.length===32&&await crypto.subtle.verify('HMAC',k,tag,message(role,hash))};
}
