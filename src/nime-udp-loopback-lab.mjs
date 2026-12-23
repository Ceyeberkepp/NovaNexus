import {createSocket} from 'node:dgram';
// Node-only localhost experiment; never expose the unauthenticated protocol.
export async function runUdpLoopback(datagrams,{timeoutMs=2000}={}){
 if(!Array.isArray(datagrams)||!datagrams.length||datagrams.length>64||!datagrams.every(p=>p instanceof Uint8Array&&p.length>0&&p.length<=1200)||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>5000)throw Error('Invalid UDP lab input');
 const sender=createSocket('udp4'),receiver=createSocket('udp4');
 const received=[];let timer,done=false;
 const start=performance.now();
 return new Promise(resolve=>{
  function finish(status){
   if(done)return;done=true;clearTimeout(timer);
   for(const socket of [sender,receiver])try{socket.close();}catch{}
   resolve({status,received,elapsedMs:performance.now()-start});
  }
  sender.on('error',()=>finish('failed'));receiver.on('error',()=>finish('failed'));
  receiver.on('message',(data,info)=>{
   if(done||info.address!=='127.0.0.1'||received.length>=datagrams.length)return;
   received.push(new Uint8Array(data));
   if(received.length===datagrams.length)finish('complete');
  });
  timer=setTimeout(()=>finish('timeout'),timeoutMs);
  receiver.bind(0,'127.0.0.1',()=>{
   if(done)return;
   const port=receiver.address().port;
   sender.bind(0,'127.0.0.1',()=>{
    if(done)return;
    for(const p of datagrams)sender.send(p,port,'127.0.0.1',err=>{if(err)finish('failed');});
   });
  });
 });
}
