import {packetizeFrame} from './nime-packet.mjs';
import {createFrameReassembler} from './nime-reassembly.mjs';
import {runUdpLoopback} from './nime-udp-loopback-lab.mjs';
// Local-only unencrypted diagnostic, never a production transport.
export async function runUdpFrameLab({data,reverse=false,timeoutMs=2000}={}){
 const packets=packetizeFrame({data,streamId:1,sequence:0,frameId:1,timestamp:0,kind:'video',keyFrame:true});
 if(packets.length>64)throw Error('Local UDP lab packet limit');
 if(reverse)packets.reverse();
 const network=await runUdpLoopback(packets,{timeoutMs});
 const assembler=createFrameReassembler();let frame=null;
 for(const packet of network.received){
  const result=assembler.push(packet,0);
  if(result.status==='complete')frame=result.frame;
 }
 assembler.expire(1000);
 const matches=!!frame&&frame.data.length===data.length&&frame.data.every((v,i)=>v===data[i]);
 return {status:network.status==='complete'&&matches?'complete':'incomplete',sent:packets.length,received:network.received.length,elapsedMs:network.elapsedMs,frame:matches?frame:null,reassembly:assembler.report()};
}
