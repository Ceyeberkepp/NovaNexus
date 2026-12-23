import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocket} from 'node:dgram';
import {webcrypto} from 'node:crypto';
import {startLocalMediaRelay} from './nime-local-media-relay.mjs';
import {createDatagramCipher} from './nime-datagram-aead.mjs';
import {encodePacket,decodePacket} from './nime-packet.mjs';
const keys=()=>({rawKey:webcrypto.getRandomValues(new Uint8Array(32)),prefix:webcrypto.getRandomValues(new Uint8Array(8))});
async function bind(t){const s=createSocket('udp4');t.after(()=>{try{s.close();}catch{}});await new Promise((resolve,reject)=>{s.once('error',reject);s.bind(0,'127.0.0.1',resolve);});return s;}
async function until(predicate){const end=performance.now()+2000;while(!predicate()){if(performance.now()>end)throw Error('Relay state timeout');await new Promise(r=>setTimeout(r,5));}}
function receive(s){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No relay packet')),2000);s.once('message',d=>{clearTimeout(timer);resolve(new Uint8Array(d));});});}
test('actual loopback relay re-encrypts a single frame independently for two subscribers',async t=>{
 const [sender,a,b]=await Promise.all([bind(t),bind(t),bind(t)]);
 const pub={port:sender.address().port,...keys()},subs=[a,b].map(s=>({port:s.address().port,...keys()}));
 const relay=await startLocalMediaRelay({publisher:pub,subscribers:subs,streamId:7,crypto:webcrypto});t.after(relay.close);
 const tx=await createDatagramCipher({...pub,crypto:webcrypto});
 const payload=new Uint8Array([1,2,3]);
 const input=await tx.seal(10,encodePacket({sequence:10,streamId:7,frameId:1,timestamp:0,kind:'audio',index:0,count:1,payload}));
 const received=Promise.all([receive(a),receive(b)]);
 sender.send(input,relay.port,'127.0.0.1');
 const packets=await received;
 assert.notDeepEqual(packets[0],packets[1]);
 for(let i=0;i<2;i++){
  const rx=await createDatagramCipher({...subs[i],crypto:webcrypto});
  const out=await rx.open(packets[i]);assert.equal(out.sequence,0);assert.deepEqual(decodePacket(out.plain).payload,payload);
  await assert.rejects(rx.open(packets[1-i]));
 }
 await until(()=>!relay.report().busy&&relay.report().forwarded===2);
 assert.equal(relay.report().accepted,1);
 sender.send(input,relay.port,'127.0.0.1');
 await until(()=>relay.report().dropped===1&&!relay.report().busy);
 const wrongStream=await tx.seal(11,encodePacket({sequence:11,streamId:8,frameId:2,timestamp:0,kind:'audio',index:0,count:1,payload}));
 sender.send(wrongStream,relay.port,'127.0.0.1');
 await until(()=>relay.report().dropped===2&&!relay.report().busy);
 a.send(input,relay.port,'127.0.0.1');
 await until(()=>relay.report().dropped===3);
 assert.equal(relay.report().forwarded,2);
});
test('rejects duplicate key material and invalid configuration before binding',async()=>{
 const k=keys();
 await assert.rejects(startLocalMediaRelay({publisher:{port:10001,...k},subscribers:[{port:10002,...k}],streamId:1,crypto:webcrypto}),/distinct/i);
 await assert.rejects(startLocalMediaRelay({publisher:{port:10001,...k},subscribers:[],streamId:1}),/invalid/i);
});
