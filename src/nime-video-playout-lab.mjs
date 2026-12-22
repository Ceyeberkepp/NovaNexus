import {createAvSync} from './nime-av-sync.mjs';

// Experimental decoded-picture/payload scheduling policy, not a renderer or decoder.
// All timestamps must be on the same timeline as observed audio playout.
export function createVideoPlayoutLab({maxFrames=24,maxBytes=8*1024*1024,maxFrameBytes=1024*1024,ackTimeoutMs=150,syncOptions}={}){
 if(!Number.isSafeInteger(maxFrames)||maxFrames<1||maxFrames>120||
    !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024||
    !Number.isSafeInteger(maxFrameBytes)||maxFrameBytes<1||maxFrameBytes>maxBytes||!Number.isFinite(ackTimeoutMs)||ackTimeoutMs<10||ackTimeoutMs>1000)throw Error('Invalid video queue limits');
 const sync=createAvSync(syncOptions),queue=[];
 let bytes=0,pending=null,lastPresented=null,token=0,lastNow=-Infinity,resetRequired=false;
 const stats={accepted:0,duplicateOrOld:0,overflow:0,lateDrops:0,displayFailures:0,displayTimeouts:0,clockCancelled:0,clockRejected:0};
 function checkNow(nowMs){
  if(!Number.isFinite(nowMs)||nowMs<lastNow)throw Error('Non-monotonic clock');
  lastNow=nowMs;
 }
 function enqueue({mediaMs,payload}){
  if(!Number.isFinite(mediaMs)||mediaMs<0||!(payload instanceof Uint8Array)||payload.byteLength===0||payload.byteLength>maxFrameBytes)throw Error('Invalid video frame');
  if(resetRequired){stats.clockRejected++;return false;}
  if((lastPresented!==null&&mediaMs<=lastPresented)||(pending&&mediaMs<=pending.frame.mediaMs)||queue.some(f=>f.mediaMs===mediaMs)){
   stats.duplicateOrOld++;return false;
  }
  if(queue.length+Number(!!pending)>=maxFrames||bytes+payload.byteLength>maxBytes){stats.overflow++;return false;}
  const frame={mediaMs,payload:Uint8Array.from(payload),size:payload.byteLength};
  queue.push(frame);queue.sort((a,b)=>a.mediaMs-b.mediaMs);bytes+=frame.size;stats.accepted++;return true;
 }
 function expirePending(nowMs){
  if(!pending||nowMs-pending.offeredAt<ackTimeoutMs)return false;
  bytes-=pending.frame.size;pending=null;stats.displayTimeouts++;return true;
 }
 function cancelPending(){if(pending){bytes-=pending.frame.size;pending=null;stats.clockCancelled++;}}
 function updateAudio(anchor){
  checkNow(anchor.nowMs);expirePending(anchor.nowMs);
  if(resetRequired)return false;
  const valid=sync.updateAudio(anchor);
  if(!valid){
   cancelPending();stats.clockCancelled+=queue.length;queue.length=0;bytes=0;resetRequired=true;return false;
  }
  if(anchor.playing===false)cancelPending();
  return true;
 }
 function next(nowMs){
  checkNow(nowMs);
  expirePending(nowMs);
  if(resetRequired)return {action:'hold',reason:'audio-clock-reset-required'};
  if(pending)return {action:'hold',reason:'awaiting-display-ack',recheckAfterMs:ackTimeoutMs-(nowMs-pending.offeredAt)};
  while(queue.length){
   const frame=queue[0],decision=sync.decideVideo({mediaMs:frame.mediaMs,nowMs});
   if(decision.action==='hold')return decision;
   queue.shift();
   if(decision.action==='drop'){bytes-=frame.size;stats.lateDrops++;continue;}
   pending={token:++token,frame,offeredAt:nowMs};
   return {...decision,token:pending.token,mediaMs:frame.mediaMs,payload:frame.payload};
  }
  return {action:'hold',reason:'empty'};
 }
 // Renderer must acknowledge with the same monotonic clock used for next().
 function acknowledge(id,displayed,nowMs){
  checkNow(nowMs);expirePending(nowMs);
  if(!pending||pending.token!==id||typeof displayed!=='boolean')return false;
  const {frame}=pending;pending=null;bytes-=frame.size;
  if(displayed&&sync.commitVideo(frame.mediaMs)){lastPresented=frame.mediaMs;return true;}
  stats.displayFailures++;return !displayed;
 }
 function reset(){
  queue.length=0;pending=null;bytes=0;lastPresented=null;lastNow=-Infinity;resetRequired=false;sync.reset();
  for(const key of Object.keys(stats))stats[key]=0;
 }
 return {enqueue,updateAudio,next,acknowledge,reset,report:()=>({...stats,queued:queue.length,inFlight:!!pending,bytes,resetRequired,sync:sync.report()})};
}
