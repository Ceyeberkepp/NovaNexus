import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadResumable} from './resumable-attachments.mjs';

const file=new File(['test data'],'example.bin',{lastModified:10});
const session={id:'upload-123',peer:2,size:file.size,chunkBytes:8*1024*1024,chunkCount:1};
const message={id:5,attachment:{name:file.name}};
function setup(t,handler,saved){
 const origFetch=globalThis.fetch, originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const data=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??saved??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>{data.delete(k);saved=null;}}});
 const calls=[];
 globalThis.fetch=async(url,options={})=>{
  const body=typeof options.body==='string'?JSON.parse(options.body):options.body;
  calls.push({url,method:options.method,body});
  return handler(url,options,body,calls);
 };
 t.after(()=>{globalThis.fetch=origFetch;if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage);else delete globalThis.localStorage;});
 return calls;
}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
test('a saved session for another recipient is rejected before publishing or canceling',async t=>{
 const calls=setup(t,()=>json({...session,peer:3,completed:true}),session.id);
 await assert.rejects(uploadResumable(file,{userId:1,peer:2}),/does not match this recipient/);
 assert.equal(calls.length,1);
 assert.match(calls[0].url,/\?id=/);
});
test('a mismatched new session is rejected before any chunk or completion',async t=>{
 const calls=setup(t,()=>json({...session,peer:3}));
 await assert.rejects(uploadResumable(file,{userId:1,peer:2}),/Invalid upload session/);
 assert.equal(calls.length,1);
});
test('a chunk with an incorrect ack never advances progress or completes',async t=>{
 const calls=setup(t,(url,options,body)=>body?.action==='start'?json(session):json({received:true,index:1,bytes:file.size}));
 const progress=[];
 await assert.rejects(uploadResumable(file,{userId:1,peer:2,onProgress:p=>progress.push(p)}),/did not confirm this chunk/);
 assert.equal(calls.length,2);
 assert.deepEqual(progress,[]);
});
test('correct start, chunk and complete support normal upload',async t=>{
 const calls=setup(t,(url,options,body)=>body?.action==='start'?json(session):body?.action==='complete'?json({message}):json({received:true,index:0,bytes:file.size}));
 const progress=[];
 assert.deepEqual(await uploadResumable(file,{userId:1,peer:2,onProgress:p=>progress.push(p)}),message);
 assert.equal(calls.length,3);
 assert.deepEqual(progress,[{uploaded:file.size,total:file.size,verifiedPreviously:false}]);
});
test('quota exhaustion does not repeat an impossible chunk request',async t=>{
 const calls=setup(t,(url,options,body)=>body?.action==='start'?json(session):json({error:'Quota exceeded'},507));
 await assert.rejects(uploadResumable(file,{userId:1,peer:2}),/Quota exceeded/);
 assert.equal(calls.length,2);
});
test('pause interrupts retry backoff before another request',async t=>{
 const controller=new AbortController();
 const calls=setup(t,()=>{setTimeout(()=>controller.abort(),10);return json({error:'Temporary failure'},503);},session.id);
 await assert.rejects(uploadResumable(file,{userId:1,peer:2,signal:controller.signal}),{name:'AbortError'});
 assert.equal(calls.length,1);
});

async function sha(blob){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');}
test('completed matching session verifies its local bytes and retries publication without PUT',async t=>{
 const hash=await sha(file);
 const calls=setup(t,(url,options,body)=>body?.action==='complete'?json({message}):json({...session,completed:true,received:[0],hashes:{0:hash}}),session.id);
 const progress=[];
 assert.deepEqual(await uploadResumable(file,{userId:1,peer:2,onProgress:p=>progress.push(p)}),message);
 assert.equal(calls.length,2);assert.equal(calls[1].body.action,'complete');
 assert.deepEqual(progress,[{uploaded:file.size,total:file.size,verifiedPreviously:true}]);
});
test('completed mismatched file never reuses its previous message',async t=>{
 const calls=setup(t,()=>json({...session,completed:true,received:[0],hashes:{0:'0'.repeat(64)}}),session.id);
 await assert.rejects(uploadResumable(file,{userId:1,peer:2}),/differs from the completed upload/);
 assert.equal(calls.length,1);
});
test('completed session with missing chunk proof fails closed without publication',async t=>{
 const calls=setup(t,()=>json({...session,completed:true}),session.id);
 await assert.rejects(uploadResumable(file,{userId:1,peer:2}),/Unable to verify the completed upload/);
 assert.equal(calls.length,1);
});
