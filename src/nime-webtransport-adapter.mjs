// Laboratory adapter only. An authenticated HTTP/3 endpoint is required.
export async function openLabWebTransport(url,{Transport=globalThis.WebTransport,timeoutMs=3000}={}){
 const endpoint=new URL(url);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.hash||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('Invalid transport endpoint');
 if(typeof Transport!=='function')return {status:'unavailable'};
 let transport,timer,writer,reader,closed=false,sending=false,reading=false;
 function close(){
  if(closed)return;closed=true;
  if(reader){try{void reader.cancel().catch(()=>{});}catch{}}
  if(writer){try{void writer.abort().catch(()=>{});}catch{}}
  try{transport?.close();}catch{}
 }
 try{
  transport=new Transport(endpoint.href);
  Promise.resolve(transport.closed).then(close,close);
  await Promise.race([transport.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Connection timeout')),timeoutMs);})]);
  if(closed)throw Error('Transport closed');
  const limit=Math.min(1200,transport.datagrams.maxDatagramSize);
  if(!Number.isInteger(limit)||limit<1)throw Error('No datagram support');
  writer=transport.datagrams.writable.getWriter();reader=transport.datagrams.readable.getReader();
  async function send(data){
   if(closed||sending||!(data instanceof Uint8Array)||!data.length||data.length>limit)return false;
   sending=true;try{await writer.write(data.slice());return !closed;}catch{close();return false;}finally{sending=false;}
  }
  async function receive(){
   if(closed||reading)return null;
   reading=true;try{const r=await reader.read();if(r.done){close();return null;}if(!(r.value instanceof Uint8Array)||!r.value.length||r.value.length>limit)return null;return r.value.slice();}catch{close();return null;}finally{reading=false;}
  }
  return {status:'ready',maxDatagramBytes:limit,send,receive,close};
 }catch{close();return {status:'failed'};}finally{clearTimeout(timer);}
}
