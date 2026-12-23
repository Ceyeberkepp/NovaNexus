// Separate v2 laboratory framing, sized for the 20-byte AEAD envelope.
export const SECURE_FRAGMENT_PAYLOAD=1152;
export function fragmentSecureFrame(data,frameId){
 if(!(data instanceof Uint8Array)||!data.length||data.length>1048576||!Number.isInteger(frameId)||frameId<0||frameId>0xffffffff)throw Error('Invalid frame');
 const count=Math.ceil(data.length/SECURE_FRAGMENT_PAYLOAD);
 return Array.from({length:count},(_,index)=>{
  const part=data.subarray(index*1152,(index+1)*1152),out=new Uint8Array(28+part.length),v=new DataView(out.buffer);
  v.setUint16(0,0x4e4d);v.setUint8(2,2);v.setUint32(4,frameId);v.setUint16(8,index);v.setUint16(10,count);v.setUint32(12,data.length);out.set(part,28);return out;
 });
}
export function parseSecureFragment(data){
 if(!(data instanceof Uint8Array)||data.length<29||data.length>1180)throw Error('Invalid fragment');
 const v=new DataView(data.buffer,data.byteOffset,data.byteLength),index=v.getUint16(8),count=v.getUint16(10),total=v.getUint32(12);
 if(v.getUint16(0)!==0x4e4d||v.getUint8(2)!==2||data[3]!==0||data.subarray(16,28).some(Boolean)||total<1||total>1048576||count!==Math.ceil(total/1152)||index>=count||data.length!==28+Math.min(1152,total-index*1152))throw Error('Invalid header');
 return {frameId:v.getUint32(4),index,count,total,payload:data.slice(28)};
}
