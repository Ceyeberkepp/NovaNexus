// Isolated packet scheduling model. No production RTP or audio device integration.
// Sequence numbers are unwrapped nonnegative integers supplied by the caller.
// Each packet represents a fixed 20 ms of audio. Arrival and playout use one clock.
export function createJitterBuffer({minDelay=40,maxDelay=200,initialDelay=60}={}){
 if(![minDelay,maxDelay,initialDelay].every(Number.isFinite)||minDelay<20||maxDelay>400||minDelay>initialDelay||initialDelay>maxDelay||[minDelay,maxDelay,initialDelay].some(x=>x%20))throw Error('Invalid playout delay');
 const packets=new Map();
 let next=null,firstSequence=null,exhausted=false,deadline=null,lastArrival=null,lastSequence=null,jitter=0,target=initialDelay,appliedDelay=initialDelay,lastClock=-Infinity,started=false,stable=0;
 const stats={received:0,played:0,missing:0,late:0,duplicate:0,rejected:0,delayAdjustments:0};
 const clock=now=>{
  if(!Number.isFinite(now)||now<lastClock)throw Error('Non-monotonic clock');
  lastClock=now;
 };
 const report=()=>({...stats,jitterMs:jitter,targetDelayMs:target,appliedDelayMs:appliedDelay,queued:packets.size,exhausted});
 function push(sequence,now){
  clock(now);
  if(!Number.isSafeInteger(sequence)||sequence<0||exhausted){stats.rejected++;return false;}
  if(next!==null&&sequence<next&&started){stats.late++;return false;}
  if(packets.has(sequence)){stats.duplicate++;return false;}
  const proposed=next===null?sequence:Math.min(next,sequence);
  // Startup reordering is limited relative to the first accepted packet, not
  // the last adjusted cursor. A rejected packet never changes that cursor.
  if((!started&&firstSequence!==null&&firstSequence-proposed>20)||
     sequence-proposed>64||(lastSequence!==null&&lastSequence-proposed>64)||packets.size>=65){stats.rejected++;return false;}
  if(next===null){firstSequence=sequence;deadline=now+appliedDelay;}
  next=proposed;
  if(lastSequence!==null&&sequence>lastSequence){
   const variation=Math.abs((now-lastArrival)-(sequence-lastSequence)*20);
   jitter+=(variation-jitter)/16;
   const desired=Math.max(minDelay,Math.min(maxDelay,Math.ceil((minDelay+4*jitter)/20)*20));
   if(desired>target){target=desired;stable=0;}
   else if(desired<target&&++stable>=50){target=Math.max(desired,target-20);stable=0;}
   else if(desired===target)stable=0;
  }
  if(lastSequence===null||sequence>lastSequence){lastSequence=sequence;lastArrival=now;}
  packets.set(sequence,true);stats.received++;return true;
 }
 // Drain at most 64 slots per call. Missing slots are explicit concealment
 // requests, not synthesized audio. An increase inserts a single 20 ms hold;
 // a decrease advances a single deadline without dropping a packet.
 function drain(now){
  clock(now);
  const events=[];
  while(deadline!==null&&deadline<=now&&events.length<64){
   if(target>appliedDelay){
    events.push({kind:'hold',atMs:deadline});
    deadline+=20;appliedDelay+=20;stats.delayAdjustments++;continue;
   }
   started=true;
   const available=packets.delete(next);
   events.push({kind:available?'packet':'missing',sequence:next,atMs:deadline});
   if(available)stats.played++;else stats.missing++;
   if(next===Number.MAX_SAFE_INTEGER){exhausted=true;deadline=null;break;}
   next++;
   deadline+=20;
   // Decrease only at a frame boundary, with at least two buffered frames.
   if(target<appliedDelay&&packets.has(next)&&packets.has(next+1)){
    deadline-=20;appliedDelay-=20;stats.delayAdjustments++;
   }
  }
  return events;
 }
 return {push,drain,report};
}
