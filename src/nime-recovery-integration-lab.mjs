import {createSequenceFeedback} from './nime-sequence-feedback.mjs';
import {createRetransmissionCache} from './nime-retransmission.mjs';

// Local trusted feedback simulation. Datagrams are already protected; recovery
// reuses the exact cached bytes and never seals a second time.
export function createRecoveryIntegrationLab({graceMs=30,ttlMs=500}={}){
 const cache=createRetransmissionCache({maxPackets:128,maxBytes:153600,ttlMs});
 const feedback=createSequenceFeedback({graceMs,maxGap:128});
 let last=-Infinity,highest=-1;
 function clock(now){if(!Number.isFinite(now)||now<last)throw Error('Nonmonotonic clock');last=now;}
 function sent(sequence,datagram,now){
  clock(now);
  if(!Number.isInteger(sequence)||sequence<=highest||sequence>0xffffffff||
    !(datagram instanceof Uint8Array)||datagram.length<21||datagram.length>1200||
    new DataView(datagram.buffer,datagram.byteOffset,datagram.byteLength).getUint32(0)!==sequence)return false;
  if(!cache.store(sequence,datagram,now))return false;
  highest=sequence;return true;
 }
 // Only invoke with a sequence already authenticated by the receiving endpoint.
 function received(sequence,now){clock(now);return feedback.receive(sequence,now);}
 function recover(now){
  clock(now);cache.expire(now);
  return feedback.due(now).flatMap(sequence=>{
   const bytes=cache.recover(sequence,now);return bytes?[{sequence,bytes}]:[];
  });
 }
 return {sent,received,recover,report:()=>({cache:cache.report(),feedback:feedback.report()})};
}
