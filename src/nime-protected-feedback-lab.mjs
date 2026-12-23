import {createDatagramCipher} from './nime-datagram-aead.mjs';
import {createAuthenticatedReceiver} from './nime-authenticated-receiver.mjs';

const TYPES={ack:1,nack:2};
const valid=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
export function encodeFeedback({kind,sequences}={}){
 if(!Object.hasOwn(TYPES,kind)||!Array.isArray(sequences)||sequences.length<1||sequences.length>64)throw Error('Invalid feedback');
 const bytes=new Uint8Array(4+4*sequences.length),view=new DataView(bytes.buffer);
 bytes.set([0x46,1,TYPES[kind],sequences.length]);
 let last=-1;
 for(let i=0;i<sequences.length;i++){
  const seq=sequences[i];if(!valid(seq)||seq<=last)throw Error('Invalid feedback sequence');
  view.setUint32(4+4*i,seq);last=seq;
 }
 return bytes;
}
export function decodeFeedback(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes[0]!==0x46||bytes[1]!==1||![1,2].includes(bytes[2])||bytes[3]<1||bytes[3]>64||bytes.length!==4+4*bytes[3])throw Error('Invalid feedback');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),sequences=[];
 for(let i=0;i<bytes[3];i++){
  const seq=view.getUint32(4+4*i);
  if(i&&seq<=sequences[i-1])throw Error('Invalid feedback sequence');
  sequences.push(seq);
 }
 return {kind:bytes[2]===1?'ack':'nack',sequences};
}
// Separate externally provisioned key/prefix for this control direction and epoch.
// Never share with a media sender. This lab does not authenticate peer identity.
export async function createProtectedFeedbackLab({role,rawKey,prefix,crypto}={}){
 if(!['sender','receiver'].includes(role))throw Error('Invalid feedback role');
 const cipher=await createDatagramCipher({rawKey,prefix,crypto});
 if(role==='sender')return {seal:(controlSequence,feedback)=>cipher.seal(controlSequence,encodeFeedback(feedback))};
 const receiver=createAuthenticatedReceiver({cipher});
 return {
  async receive(envelope){
   const result=await receiver.receive(envelope);
   if(result.status!=='accepted')return {status:result.status};
   try{return {status:'accepted',sequence:result.sequence,feedback:decodeFeedback(result.plain)};}
   catch{return {status:'invalid-feedback'};}
  },
  close:receiver.close
 };
}
