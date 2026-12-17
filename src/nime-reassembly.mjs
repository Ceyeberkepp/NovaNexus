import {decodePacket,MAX_FRAME_BYTES,MAX_PAYLOAD_BYTES} from './nime-packet.mjs';

// One instance per future authenticated session. This is not replay protection.
// Caller supplies monotonic milliseconds; completed/expired IDs have short tombstones.
export function createFrameReassembler({ttlMs=500,maxFrames=16,maxBytes=4*MAX_FRAME_BYTES}={}){
 if(!Number.isInteger(ttlMs)||ttlMs<20||ttlMs>5000||!Number.isInteger(maxFrames)||maxFrames<1||maxFrames>64||!Number.isInteger(maxBytes)||maxBytes<MAX_PAYLOAD_BYTES||maxBytes>16*MAX_FRAME_BYTES)throw Error('Invalid reassembly limits');
 const pending=new Map(), retired=new Map();
 let used=0,last=-Infinity,blockedUntil=-Infinity;
 const stats={completed:0,expired:0,duplicate:0,rejected:0};
 function retire(key,now){
  // Fail closed under tombstone pressure rather than allow immediate recreation.
  if(retired.size>=4096&&!retired.has(key)){blockedUntil=Math.max(blockedUntil,now+ttlMs);return;}
  retired.set(key,now+ttlMs);
 }
 function remove(key,now){
  const f=pending.get(key);
  if(f){used-=f.bytes;pending.delete(key);}
  retire(key,now);
 }
 function expire(now){
  if(!Number.isFinite(now)||now<last)throw Error('Non-monotonic clock');
  last=now;
  for(const [key,until] of retired)if(until<=now)retired.delete(key);
  for(const [key,f] of pending)if(now>=f.deadline){remove(key,now);stats.expired++;}
 }
 function push(datagram,now){
  expire(now);
  let p;
  try{p=decodePacket(datagram);}catch{stats.rejected++;return {status:'rejected'};}
  const key=p.streamId+':'+p.frameId;
  if(retired.has(key)){stats.duplicate++;return {status:'duplicate'};}
  const start=p.sequence-p.index;
  if(start<0||start+p.count-1>0xffffffff||(p.count-1)*MAX_PAYLOAD_BYTES+(p.index===p.count-1?p.payload.length:1)>MAX_FRAME_BYTES){stats.rejected++;return {status:'rejected'};}
  let f=pending.get(key);
  if(!f){
   if(now<blockedUntil||pending.size>=maxFrames||used+p.payload.length>maxBytes){stats.rejected++;return {status:'capacity'};}
   f={start,count:p.count,kind:p.kind,keyFrame:p.keyFrame,timestamp:p.timestamp,deadline:now+ttlMs,parts:new Map(),bytes:0};
   pending.set(key,f);
  }
  if(f.start!==start||f.count!==p.count||f.kind!==p.kind||f.keyFrame!==p.keyFrame||f.timestamp!==p.timestamp){remove(key,now);stats.rejected++;return {status:'conflict'};}
  const old=f.parts.get(p.index);
  if(old){
   if(old.length!==p.payload.length||old.some((v,i)=>v!==p.payload[i])){remove(key,now);stats.rejected++;return {status:'conflict'};}
   stats.duplicate++;return {status:'duplicate'};
  }
  if(f.bytes+p.payload.length>MAX_FRAME_BYTES||used+p.payload.length>maxBytes){remove(key,now);stats.rejected++;return {status:'capacity'};}
  f.parts.set(p.index,p.payload);f.bytes+=p.payload.length;used+=p.payload.length;
  if(f.parts.size!==f.count)return {status:'pending'};
  const data=new Uint8Array(f.bytes);
  let offset=0;
  for(let i=0;i<f.count;i++){const part=f.parts.get(i);data.set(part,offset);offset+=part.length;}
  remove(key,now);stats.completed++;
  return {status:'complete',frame:{streamId:p.streamId,frameId:p.frameId,timestamp:f.timestamp,kind:f.kind,keyFrame:f.keyFrame,data}};
 }
 return {push,expire,report:()=>({...stats,pending:pending.size,bufferedBytes:used,tombstones:retired.size})};
}
