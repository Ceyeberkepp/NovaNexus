import {createDatagramCipher} from './nime-datagram-aead.mjs';
import {createReplayWindow} from './nime-replay-window.mjs';
import {runUdpLoopback} from './nime-udp-loopback-lab.mjs';
import {calculateDatagramBudget} from './nime-secure-packet-budget.mjs';
// Local diagnostic only. Each run uses fresh random key and nonce prefix.
export async function runEncryptedUdpLab({payloads,crypto=globalThis.crypto,reverse=false,timeoutMs=2000}={}){
 const budget=calculateDatagramBudget();
 if(!Array.isArray(payloads)||!payloads.length||payloads.length>64||!payloads.every(p=>p instanceof Uint8Array&&p.length>0&&p.length<=budget.plaintextLimit)||!crypto?.getRandomValues)throw Error('Invalid lab input');
 const rawKey=crypto.getRandomValues(new Uint8Array(32)),prefix=crypto.getRandomValues(new Uint8Array(8));
 let sender,receiver;
 try{sender=await createDatagramCipher({rawKey,prefix,crypto});receiver=await createDatagramCipher({rawKey,prefix,crypto});}finally{rawKey.fill(0);}
 const envelopes=[];
 for(let i=0;i<payloads.length;i++)envelopes.push(await sender.seal(i,payloads[i]));
 if(reverse)envelopes.reverse();
 const network=await runUdpLoopback(envelopes,{timeoutMs});
 const replay=createReplayWindow(),received=new Map();let rejected=0;
 for(const packet of network.received){
  try{
   const opened=await receiver.open(packet);
   if(!replay.accept(opened.sequence)||opened.sequence>=payloads.length){rejected++;continue;}
   received.set(opened.sequence,opened.plain);
  }catch{rejected++;}
 }
 const matches=payloads.every((p,i)=>{const q=received.get(i);return q&&q.length===p.length&&p.every((v,j)=>v===q[j]);});
 return {status:network.status==='complete'&&matches&&!rejected?'complete':'incomplete',sent:payloads.length,received:received.size,rejected,elapsedMs:network.elapsedMs};
}
