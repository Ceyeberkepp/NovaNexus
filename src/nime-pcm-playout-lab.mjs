// Isolated PCM playout integration. No playback devices, WebRTC or live routes.
import {createJitterBuffer} from './nime-jitter-buffer.mjs';
import {createPcmConcealment} from './nime-pcm-concealment.mjs';

export function createPcmPlayoutLab({channels=1,minDelay=40,maxDelay=200,initialDelay=60}={}){
 if(![1,2].includes(channels))throw Error('Invalid channel count');
 const config={minDelay,maxDelay,initialDelay};
 let timing=createJitterBuffer(config),concealment=createPcmConcealment({channels});
 const payloads=new Map();
 let invalid=0,slots=0,samples=0;
 function push(sequence,pcm,now){
  if(!(pcm instanceof Float32Array)||pcm.length!==960*channels){invalid++;return false;}
  if(!timing.push(sequence,now))return false;
  // Copy caller-owned PCM before queuing, including out-of-order packets.
  payloads.set(sequence,pcm.slice());
  return true;
 }
 function drain(now){
  const events=timing.drain(now);
  return events.map(event=>{
   let pcm;
   if(event.kind==='packet'){
    const original=payloads.get(event.sequence);
    if(!original)throw Error('Playout packet payload missing');
    payloads.delete(event.sequence);
    pcm=concealment.process('packet',original);
   }else pcm=concealment.process(event.kind);
   slots++;samples+=960;
   return {...event,pcm};
  });
 }
 function reset(){
  timing=createJitterBuffer(config);concealment=createPcmConcealment({channels});
  payloads.clear();invalid=0;slots=0;samples=0;
 }
 function report(){
  return {channels,sampleRate:48000,invalid,slots,samplesPerChannel:samples,queuedPayloads:payloads.size,timing:timing.report(),concealment:concealment.report()};
 }
 return {push,drain,reset,report};
}
