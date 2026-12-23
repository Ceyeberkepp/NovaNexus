import {packetizeFrame} from './nime-packet.mjs';
import {createFrameReassembler} from './nime-reassembly.mjs';
export function runTransportLoopback({data,drop=[],reverse=false,duplicate=false}={}){
 if(!Array.isArray(drop)||drop.length>1024||!drop.every(n=>Number.isInteger(n)&&n>=0))throw Error('Invalid loss list');
 const packets=packetizeFrame({data,streamId:1,sequence:0,frameId:1,timestamp:0,kind:'video',keyFrame:true});
 const missing=new Set(drop),order=packets.map((_,i)=>i);if(reverse)order.reverse();
 const b=createFrameReassembler({ttlMs:500});let now=0,frame=null;
 for(const i of order){if(missing.has(i))continue;const result=b.push(packets[i],now++/100);if(result.status==='complete')frame=result.frame;if(duplicate)b.push(packets[i],now++/100);}
 b.expire(1000);
 return {status:frame?'complete':'incomplete',data:frame?.data??null,sent:packets.length,networkDropped:order.filter(i=>missing.has(i)).length,...b.report()};
}
