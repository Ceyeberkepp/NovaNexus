const endpoint='/api/messages/uploads';
const chunkBytes=8*1024*1024;
export const maxResumableBytes=45_000_000_000;
async function request(url,options={}){
 const res=await fetch(url,{credentials:'same-origin',...options});
 const data=await res.json().catch(()=>({}));
 if(!res.ok){const error=new Error(data.error||'Transfer failed (HTTP '+res.status+')');error.status=res.status;throw error;}
 return data;
}
function post(action,body,signal){return request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body}),signal});}
async function digest(blob){
 const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function waitForRetry(ms,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const finish=()=>{signal?.removeEventListener('abort',aborted);resolve();};
  const aborted=()=>{clearTimeout(timer);signal?.removeEventListener('abort',aborted);reject(signal.reason);};
  const timer=setTimeout(finish,ms);
  signal?.addEventListener('abort',aborted,{once:true});
 });
}
async function retry(fn,signal){
 for(let i=0;;i++){
  signal?.throwIfAborted();
  try{return await fn()}catch(error){
   if(signal?.aborted||i>=3||error.status===507||(error.status&&error.status<500&&error.status!==429))throw error;
   await waitForRetry(500*2**i,signal);
  }
 }
}
function forgetSession(key,id){
 try{if(localStorage.getItem(key)===id)localStorage.removeItem(key);}catch{}
}
function validSession(session,id,file,peer){
 return typeof id==='string'&&id.length>0&&session.id===id&&session.peer===Number(peer)&&session.size===file.size&&session.chunkBytes===chunkBytes&&session.chunkCount===Math.ceil(file.size/chunkBytes);
}
// A fingerprint based on bounded samples avoids reading the entire file.
async function fingerprint(file){
 const sample=1024*1024;
 const first=file.slice(0,sample),last=file.slice(Math.max(0,file.size-sample));
 return digest(new Blob([JSON.stringify([file.name,file.size,file.lastModified]),first,last]));
}
export async function fetchTransferCapability(signal){
 const result=await request(endpoint,{signal});
 return {enabled:result.enabled===true,maxBytes:Number.isSafeInteger(result.maxBytes)&&result.maxBytes>0?Math.min(result.maxBytes,maxResumableBytes):0};
}
export async function uploadResumable(file,{userId,peer,signal,onProgress=()=>{},onSession=()=>{}}){
 if(!file||!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxResumableBytes)throw Error('Select a nonempty file up to 45 GB');
 if(!globalThis.crypto?.subtle)throw Error('Secure HTTPS is required for large file transfers');
 const key='nexus.upload.v1.'+userId+'.'+peer+'.'+await fingerprint(file);
 signal?.throwIfAborted();
 let id;try{id=localStorage.getItem(key)}catch{}
 let session;
 if(id){
  try{session=await retry(()=>request(endpoint+'?id='+encodeURIComponent(id),{signal}),signal)}
  catch(error){if(error.status!==404&&error.status!==410)throw error;forgetSession(key,id);}
 }
 if(!session){
  // Starting is intentionally not automatically retried: a lost response
  // could otherwise reserve another upload. Server expiry cleans abandoned sessions.
  session=await post('start',{peer,name:file.name,size:file.size},signal);
  id=session.id;
  if(!validSession(session,id,file,peer))throw Error('Invalid upload session');
  try{localStorage.setItem(key,id)}catch{}
 }
 if(!validSession(session,id,file,peer)){forgetSession(key,id);throw Error('Saved transfer does not match this recipient or file. Select the file again to start a new transfer.');}
 if(!session.completed)onSession({id,cancel:async()=>{await post('cancel',{id});forgetSession(key,id);}});
 const received=new Set(session.received||[]);
 let uploaded=0;
 for(let index=0;index<session.chunkCount;index++){
  if(signal?.aborted)throw signal.reason;
  const start=index*chunkBytes,end=Math.min(start+chunkBytes,file.size);
  const blob=file.slice(start,end);
  // Hash local chunks before skipping them; a sampled fingerprint alone is insufficient.
  const checksum=await digest(blob);
  signal?.throwIfAborted();
  const verified=received.has(index)&&session.hashes?.[index]===checksum;
  if(session.completed&&!verified){
   // A lost completion response is safe to retry only after every saved byte
   // matches. A sampled filename/fingerprint is not a full content identity.
   if(received.has(index)&&typeof session.hashes?.[index]==='string'){
    forgetSession(key,id);
    throw Error('The selected file differs from the completed upload. Select it again to start a new transfer.');
   }
   throw Error('Unable to verify the completed upload. Check the conversation before retrying.');
  }
  if(received.has(index)&&session.hashes?.[index]&&!verified)throw Error('The selected file differs from the saved upload. Cancel the saved transfer before starting again.');
  if(!verified){
   const ack=await retry(()=>request(endpoint+'/chunk?id='+encodeURIComponent(id)+'&index='+index,{method:'PUT',headers:{'Content-Type':'application/octet-stream','X-Chunk-SHA256':checksum},body:blob,signal}),signal);
   if(ack.received!==true||ack.index!==index||ack.bytes!==blob.size)throw Error('Server did not confirm this chunk. Resume the transfer to verify its saved status.');
  }
  uploaded+=blob.size;onProgress({uploaded,total:file.size,verifiedPreviously:verified});
 }
 const result=await retry(()=>post('complete',{id},signal),signal);
 if(!result.message?.id||!result.message?.attachment)throw Error('Server did not confirm attachment');
 forgetSession(key,id);
 return result.message;
}
