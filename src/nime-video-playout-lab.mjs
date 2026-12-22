import {createAvSync} from './nime-av-sync.mjs';

// Experimental decoded-picture/payload scheduling policy, not a renderer or decoder.
// All timestamps must be on the same timeline as observed audio playout.
export function createVideoPlayoutLab({maxFrames=24,maxBytes=8*1024*1024,maxFrameBytes=1024*1024,syncOptions}={}){
 if(!Number.isSafeInteger(maxFrames)||maxFrames<1||maxFrames>120||
    !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024||
    !Number.isSafeInteger(maxFrameBytes)||maxFrameBytes<1||maxFrameBytes>maxBytes)throw Error('Invalid video queue limits');
 const sync=createAvSync(syncOptions),queue=[];
 let bytes=0,pending=null,lastPresented=null,token=0,lastNow=-Infinity;
 const stats={accepted:0,duplicateOrOld:0,overflow:0,lateDrops:0,displayFailures:0};
 function checkNow(nowMs){
  if(!Number.isFinite(nowMs)||nowMs<lastNow)throw Error('Non-monotonic clock');
  lastNow=nowMs;
 }
 function enqueue({mediaMs,payload}){
  if(!Number.isFinite(mediaMs)||mediaMs<0||!(payload instanceof Uint8Array)||payload.byteLength===0||payload.byteLength>maxFrameBytes)throw Error('Invalid video frame');
  if((lastPresented!==null&&mediaMs<=lastPresented)||(pending&&mediaMs<=pending.frame.mediaMs)||queue.some(f=>f.mediaMs===mediaMs)){
   stats.duplicateOrOld++;return false;
  }
  if(queue.length+Number(!!pending)>=maxFrames||bytes+payload.byteLength>maxBytes){stats.overflow++;return false;}
  const frame={mediaMs,payload:Uint8Array.from(payload),size:payload.byteLength};
  queue.push(frame);queue.sort((a,b)=>a.mediaMs-b.mediaMs);bytes+=frame.size;stats.accepted++;return true;
 }
 function updateAudio(anchor){checkNow(anchor.nowMs);return sync.updateAudio(anchor);}
 function next(nowMs){
  checkNow(nowMs);
  if(pending)return {action:'hold',reason:'awaiting-display-ack'};
  while(queue.length){
   const frame=queue[0],decision=sync.decideVideo({mediaMs:frame.mediaMs,nowMs});
   if(decision.action==='hold')return decision;
   queue.shift();
   if(decision.action==='drop'){bytes-=frame.size;stats.lateDrops++;continue;}
   pending={token:++token,frame};
   return {...decision,token:pending.token,mediaMs:frame.mediaMs,payload:frame.payload};
  }
  return {action:'hold',reason:'empty'};
 }
 function acknowledge(id,displayed){
  if(!pending||pending.token!==id||typeof displayed!=='boolean')return false;
  const {frame}=pending;pending=null;bytes-=frame.size;
  if(displayed&&sync.commitVideo(frame.mediaMs)){lastPresented=frame.mediaMs;return true;}
  stats.displayFailures++;return !displayed;
 }
 function reset(){
  queue.length=0;pending=null;bytes=0;lastPresented=null;lastNow=-Infinity;sync.reset();
  for(const key of Object.keys(stats))stats[key]=0;
 }
 return {enqueue,updateAudio,next,acknowledge,reset,report:()=>({...stats,queued:queue.length,inFlight:!!pending,bytes,sync:sync.report()})};
}
