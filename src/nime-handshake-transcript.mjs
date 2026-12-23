export async function hashHandshakeTranscript({roomId,participantId,clientPublic,serverPublic,clientNonce,serverNonce,crypto=globalThis.crypto}={}){
 const enc=new TextEncoder();
 function id(s){if(typeof s!=='string'||!s.length||s.length>128||!/^[A-Za-z0-9_.:-]+$/.test(s))throw Error('Invalid identity');return enc.encode(s);}
 function bytes(x,n){if(!(x instanceof Uint8Array)||x.length!==n)throw Error('Invalid handshake field');return x.slice();}
 if(!crypto?.subtle)throw Error('Crypto unavailable');
 const parts=[enc.encode('NIME-handshake-v1'),id(roomId),id(participantId),bytes(clientPublic,65),bytes(serverPublic,65),bytes(clientNonce,32),bytes(serverNonce,32)];
 const out=new Uint8Array(parts.reduce((sum,p)=>sum+2+p.length,0));const v=new DataView(out.buffer);let pos=0;
 for(const p of parts){v.setUint16(pos,p.length);pos+=2;out.set(p,pos);pos+=p.length;}
 return new Uint8Array(await crypto.subtle.digest('SHA-256',out));
}
