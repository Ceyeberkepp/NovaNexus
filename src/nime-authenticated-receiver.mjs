import {createReplayWindow} from './nime-replay-window.mjs';
// One receiver per authenticated direction and epoch; no unbounded async queue.
export function createAuthenticatedReceiver({cipher,windowSize=1024}={}){
 if(typeof cipher?.open!=='function')throw Error('Missing cipher');
 const replay=createReplayWindow({size:windowSize});let busy=false,closed=false;
 async function receive(envelope){
  if(closed||busy)return {status:closed?'closed':'busy'};
  if(!(envelope instanceof Uint8Array)||envelope.length<21||envelope.length>1200)return {status:'invalid'};
  const copy=envelope.slice(),seq=new DataView(copy.buffer).getUint32(0);
  if(!replay.eligible(seq))return {status:'replay'};
  busy=true;
  try{
   const result=await cipher.open(copy);
   if(closed)return {status:'closed'};
   if(result.sequence!==seq||!(result.plain instanceof Uint8Array)||!result.plain.length||result.plain.length>1180)return {status:'invalid'};
   if(!replay.accept(seq))return {status:'replay'};
   return {status:'accepted',sequence:seq,plain:result.plain};
  }catch{return {status:'authentication-failed'};}finally{busy=false;}
 }
 return {receive,close:()=>{closed=true;},report:()=>({...replay.report(),closed,busy})};
}
