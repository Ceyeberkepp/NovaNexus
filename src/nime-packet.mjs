// Experimental wire format, not RTP and not a secure transport by itself.
// Authentication, encryption, session negotiation and replay protection belong
// to the future authenticated transport layer. Never send this directly in production.
export const HEADER_BYTES=28,MAX_DATAGRAM_BYTES=1200,MAX_PAYLOAD_BYTES=MAX_DATAGRAM_BYTES-HEADER_BYTES;
export const MAX_FRAME_BYTES=1024*1024;
const MAX_FRAGMENTS=Math.ceil(MAX_FRAME_BYTES/MAX_PAYLOAD_BYTES);
const u32=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
const u16=n=>Number.isInteger(n)&&n>=0&&n<=65535;
export function encodePacket({streamId,sequence,frameId,timestamp,kind,keyFrame=false,index,count,payload}){
 if(![streamId,sequence,frameId,timestamp].every(u32)||!['audio','video'].includes(kind)||typeof keyFrame!=='boolean'||(kind==='audio'&&keyFrame)||!u16(index)||!u16(count)||count<1||count>MAX_FRAGMENTS||index>=count||!(payload instanceof Uint8Array)||!payload.length||payload.length>MAX_PAYLOAD_BYTES||(index<count-1&&payload.length!==MAX_PAYLOAD_BYTES))throw Error('Invalid NIME packet');
 const bytes=new Uint8Array(HEADER_BYTES+payload.length),v=new DataView(bytes.buffer);
 v.setUint16(0,0x4e4d);v.setUint8(2,1);v.setUint8(3,(kind==='video'?1:0)|(keyFrame?2:0));
 v.setUint32(4,streamId);v.setUint32(8,sequence);v.setUint32(12,frameId);v.setUint32(16,timestamp);
 v.setUint16(20,index);v.setUint16(22,count);v.setUint16(24,payload.length);v.setUint16(26,0);
 bytes.set(payload,HEADER_BYTES);return bytes;
}
export function decodePacket(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<=HEADER_BYTES||bytes.length>MAX_DATAGRAM_BYTES)throw Error('Invalid datagram length');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),flags=v.getUint8(3);
 const index=v.getUint16(20),count=v.getUint16(22),length=v.getUint16(24);
 if(v.getUint16(0)!==0x4e4d||v.getUint8(2)!==1||(flags&~3)||flags===2||v.getUint16(26)!==0||count<1||count>MAX_FRAGMENTS||index>=count||length!==bytes.length-HEADER_BYTES||(index<count-1&&length!==MAX_PAYLOAD_BYTES))throw Error('Invalid NIME header');
 return {kind:flags&1?'video':'audio',keyFrame:!!(flags&2),streamId:v.getUint32(4),sequence:v.getUint32(8),frameId:v.getUint32(12),timestamp:v.getUint32(16),index,count,payload:bytes.slice(HEADER_BYTES)};
}
export function packetizeFrame({data,streamId,sequence,frameId,timestamp,kind,keyFrame=false}){
 if(!(data instanceof Uint8Array)||data.length<1||data.length>MAX_FRAME_BYTES||!u32(sequence))throw Error('Invalid frame');
 const count=Math.ceil(data.length/MAX_PAYLOAD_BYTES);
 // Do not wrap a sequence within a frame; a future session layer must rekey.
 if(sequence+count-1>0xffffffff)throw Error('Sequence exhausted');
 return Array.from({length:count},(_,index)=>encodePacket({streamId,sequence:sequence+index,frameId,timestamp,kind,keyFrame,index,count,payload:data.subarray(index*MAX_PAYLOAD_BYTES,(index+1)*MAX_PAYLOAD_BYTES)}));
}
