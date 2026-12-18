import {createSocket} from 'node:dgram';
import {createDatagramCipher} from './nime-datagram-aead.mjs';
import {createAuthenticatedReceiver} from './nime-authenticated-receiver.mjs';
import {decodePacket,encodePacket} from './nime-packet.mjs';

// Experimental loopback-only relay. Fixed trusted endpoints and independent
// directional keys must be provisioned by the test caller. No public admission.
export async function startLocalMediaRelay({publisher,subscribers,streamId,crypto}={}){
 const validPort=p=>Number.isInteger(p)&&p>0&&p<=65535;
 const validPeer=p=>p&&validPort(p.port)&&p.rawKey instanceof Uint8Array&&p.rawKey.length===32&&p.prefix instanceof Uint8Array&&p.prefix.length===8;
 if(!validPeer(publisher)||!Array.isArray(subscribers)||!subscribers.length||subscribers.length>8||
 !subscribers.every(validPeer)||!Number.isInteger(streamId)||streamId<0||streamId>0xffffffff)throw Error('Invalid relay configuration');
 const peers=[publisher,...subscribers];
 if(new Set(peers.map(p=>p.port)).size!==peers.length||
 new Set(peers.map(p=>Buffer.from(p.rawKey).toString('hex'))).size!==peers.length)throw Error('Distinct peer ports and keys required');
 const input=createAuthenticatedReceiver({cipher:await createDatagramCipher({...publisher,crypto})});
 const outputs=await Promise.all(subscribers.map(async p=>({port:p.port,cipher:await createDatagramCipher({...p,crypto}),sequence:0})));
 const socket=createSocket('udp4'),publisherPort=publisher.port;
 let closed=false,busy=false,accepted=0,dropped=0,forwarded=0;
 function close(){if(!closed){closed=true;input.close();try{socket.close();}catch{}}}
 function send(packet,port){return new Promise(resolve=>{try{socket.send(packet,port,'127.0.0.1',err=>resolve(!err));}catch{resolve(false);}});}
 socket.on('message',async (data,info)=>{
  if(closed||busy||info.address!=='127.0.0.1'||info.port!==publisherPort||data.length>1200){dropped++;return;}
  busy=true;
  try{
   const result=await input.receive(new Uint8Array(data));
   if(closed||result.status!=='accepted'){dropped++;return;}
   const p=decodePacket(result.plain);
   if(p.streamId!==streamId||p.sequence!==result.sequence||p.count!==1){dropped++;return;}
   accepted++;
   for(const out of outputs){
    if(closed)break;
    if(out.sequence>0xffffffff){dropped++;continue;}
    const sequence=out.sequence++;
    const envelope=await out.cipher.seal(sequence,encodePacket({...p,sequence}));
    if(closed)break;
    if(await send(envelope,out.port))forwarded++;else dropped++;
   }
  }catch{dropped++;}finally{busy=false;}
 });
 try{
  await new Promise((resolve,reject)=>{
   socket.once('error',reject);
   socket.bind(0,'127.0.0.1',()=>{socket.removeListener('error',reject);socket.on('error',close);resolve();});
  });
 }catch(err){close();throw err;}
 return {port:socket.address().port,close,report:()=>({accepted,dropped,forwarded,closed,busy})};
}
