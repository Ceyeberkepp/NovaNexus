import {createDatagramCipher} from './nime-datagram-aead.mjs';
import {createReplayWindow} from './nime-replay-window.mjs';
import {packetizeFrame,decodePacket} from './nime-packet.mjs';
import {createFrameReassembler} from './nime-reassembly.mjs';
// A fresh externally provisioned directional key/prefix is required for every instance.
export async function createSecureFrameLab({rawKey,prefix,crypto}={}){
 const cipher=await createDatagramCipher({rawKey,prefix,crypto});
 const replay=createReplayWindow(),assembler=createFrameReassembler();let busy=false;
 async function send({data,sequence,...fields}){
  if(!(data instanceof Uint8Array)||!data.length||data.length>1152)throw Error('Single encrypted frame limit');
  const [packet]=packetizeFrame({...fields,data,sequence});
  return cipher.seal(sequence,packet);
 }
 async function receive(envelope,now){
  if(busy)return {status:'busy'};
  if(!(envelope instanceof Uint8Array)||envelope.length<21||envelope.length>1200)return {status:'invalid'};
  busy=true;
  try{
   const seq=new DataView(envelope.buffer,envelope.byteOffset,envelope.byteLength).getUint32(0);
   if(!replay.eligible(seq))return {status:'replay'};
   const opened=await cipher.open(envelope);
   const p=decodePacket(opened.plain);
   if(p.sequence!==opened.sequence||p.count!==1)return {status:'invalid'};
   if(!replay.accept(seq))return {status:'replay'};
   return assembler.push(opened.plain,now);
  }catch{return {status:'rejected'};}finally{busy=false;}
 }
 return {send,receive};
}
