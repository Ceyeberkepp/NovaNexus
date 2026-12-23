import test from 'node:test';
import assert from 'node:assert/strict';
import {encodePacket,decodePacket,packetizeFrame,MAX_PAYLOAD_BYTES,MAX_DATAGRAM_BYTES,MAX_FRAME_BYTES} from './nime-packet.mjs';
const fields={streamId:7,sequence:100,frameId:42,timestamp:90000,kind:'video',keyFrame:true};
test('packetization preserves byte order and metadata',()=>{
 const data=Uint8Array.from({length:MAX_PAYLOAD_BYTES*2+17},(_,i)=>i%251);
 const packets=packetizeFrame({...fields,data});
 assert.equal(packets.length,3);
 const recovered=new Uint8Array(data.length);
 let offset=0;
 for(const [i,p] of packets.entries()){
  assert.ok(p.length<=MAX_DATAGRAM_BYTES);
  const d=decodePacket(p);
  assert.equal(d.index,i);assert.equal(d.count,3);assert.equal(d.sequence,100+i);
  for(const k of ['streamId','frameId','timestamp','kind','keyFrame'])assert.equal(d[k],fields[k]);
  recovered.set(d.payload,offset);offset+=d.payload.length;
 }
 assert.deepEqual(recovered,data);
});
test('rejects malformed headers and truncated packets',()=>{
 const p=packetizeFrame({...fields,data:new Uint8Array(16)})[0];
 for(const [index,value] of [[0,0],[2,2],[3,255],[26,1],[25,0]]){
  const broken=p.slice();broken[index]=value;assert.throws(()=>decodePacket(broken));
 }
 assert.throws(()=>decodePacket(p.slice(0,-1)));
 assert.throws(()=>decodePacket(new Uint8Array(MAX_DATAGRAM_BYTES+1)));
});
test('rejects invalid geometry, sequence exhaustion and inconsistent flags',()=>{
 assert.throws(()=>packetizeFrame({...fields,data:new Uint8Array(MAX_FRAME_BYTES+1)}));
 assert.throws(()=>packetizeFrame({...fields,sequence:0xffffffff,data:new Uint8Array(MAX_PAYLOAD_BYTES+1)}));
 assert.throws(()=>encodePacket({...fields,kind:'audio',index:0,count:1,payload:new Uint8Array(1)}));
 assert.throws(()=>encodePacket({...fields,index:0,count:2,payload:new Uint8Array(1)}));
});
