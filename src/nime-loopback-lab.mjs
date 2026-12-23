import {labCodecs} from './nime-encoder-lab.mjs';
import {benchmarkConfig} from './nime-benchmark-profiles.mjs';

// Synthetic frames only. Never opens a device or connects to a meeting.
export async function runLoopbackLab({codec='h264',profile='360p30',acceleration='no-preference',signal,env=globalThis}={}){
 if(!Object.hasOwn(labCodecs,codec)||!['no-preference','prefer-hardware','prefer-software'].includes(acceleration))throw Error('Invalid lab configuration');
 const E=env.VideoEncoder,D=env.VideoDecoder,F=env.VideoFrame;
 if(!E?.isConfigSupported||!D?.isConfigSupported||!F||!env.document?.createElement)return {status:'unavailable'};
 if(signal?.aborted)return {status:'cancelled'};
 const {width,height,fps,bitrate,codec:codecString}=benchmarkConfig(profile,codec);
 const config={codec:codecString,width,height,bitrate,framerate:fps,hardwareAcceleration:acceleration,latencyMode:'realtime'};
 let encoder,decoder,timer,abortHandler,stopped=false,failure=null,decoderConfig=null,bytes=0,decoded=0,firstOutputMs=null,dimensionsOk=true;
 const chunks=[],expected=new Set(),seen=new Set();
 const clock=()=>env.performance.now();
 const work=async()=>{
  const support=await E.isConfigSupported(config);
  if(stopped)return {status:'cancelled'};
  if(!support.supported)return {status:'unsupported',stage:'encoder'};
  const canvas=env.document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)return {status:'unavailable'};
  encoder=new E({output:(chunk,metadata)=>{
   if(stopped||failure)return;
   if(chunks.length>=60||bytes+chunk.byteLength>8*1024*1024){failure=Error('Output limit');return;}
   if(metadata?.decoderConfig){
    if(decoderConfig){failure=Error('Unexpected configuration change');return;}
    decoderConfig={...metadata.decoderConfig};
    if(decoderConfig.description)decoderConfig.description=new Uint8Array(decoderConfig.description instanceof ArrayBuffer?decoderConfig.description:decoderConfig.description.buffer,decoderConfig.description.byteOffset||0,decoderConfig.description.byteLength).slice();
   }
   chunks.push(chunk);bytes+=chunk.byteLength;
  },error:e=>{failure=e;}});
  encoder.configure(config);
  const encodeStart=clock();
  for(let i=0;i<30;i++){
   if(stopped)return {status:'cancelled'};
   if(failure)throw failure;
   ctx.fillStyle='#172554';ctx.fillRect(0,0,width,height);
   ctx.fillStyle='#e0e7ff';ctx.fillRect(i*width/38,height/9+(i%5)*height/8,width/6,height/4);
   const timestamp=Math.round(i*1000000/fps);expected.add(timestamp);
   const frame=new F(canvas,{timestamp,duration:Math.round(1000000/fps)});
   try{encoder.encode(frame,{keyFrame:i===0});}finally{frame.close();}
   if(encoder.encodeQueueSize>=4)await encoder.flush();
   await new Promise(resolve=>env.setTimeout(resolve,0));
  }
  await encoder.flush();
  if(stopped)return {status:'cancelled'};
  if(failure)throw failure;
  const encodeMs=clock()-encodeStart;
  if(!chunks.length||!decoderConfig||chunks[0].type!=='key')return {status:'failed',stage:'bitstream'};
  encoder.close();encoder=null;
  const decodeConfig={...decoderConfig,hardwareAcceleration:acceleration,optimizeForLatency:true};
  const decodeSupport=await D.isConfigSupported(decodeConfig);
  if(stopped)return {status:'cancelled'};
  if(!decodeSupport.supported)return {status:'unsupported',stage:'decoder'};
  const decodeStart=clock();
  decoder=new D({output:frame=>{
   try{
    if(stopped)return;
    if(firstOutputMs===null)firstOutputMs=clock()-decodeStart;
    decoded++;
    dimensionsOk=dimensionsOk&&frame.displayWidth===width&&frame.displayHeight===height;
    if(!expected.has(frame.timestamp)||seen.has(frame.timestamp))dimensionsOk=false;
    seen.add(frame.timestamp);
   }finally{frame.close();}
  },error:e=>{failure=e;}});
  decoder.configure(decodeConfig);
  for(const chunk of chunks){
   if(stopped)return {status:'cancelled'};
   if(failure)throw failure;
   decoder.decode(chunk);
   // A decoder flush requires the next chunk to be a keyframe. Drain only at the end.
   while(decoder.decodeQueueSize>=4&&!stopped&&!failure)await new Promise(resolve=>env.setTimeout(resolve,4));
   await new Promise(resolve=>env.setTimeout(resolve,0));
  }
  await decoder.flush();
  if(stopped)return {status:'cancelled'};
  if(failure)throw failure;
  const decodeMs=clock()-decodeStart;
  return {status:decoded===30&&seen.size===30&&dimensionsOk?'complete':'incomplete',codec,profile,width,height,targetFps:fps,accelerationRequested:acceleration,submittedFrames:30,encodedChunks:chunks.length,decodedFrames:decoded,bytes,encodeMs,decodeMs,firstOutputMs,decodeThroughputFps:decodeMs>0?decoded*1000/decodeMs:null,frameIntegrity:dimensionsOk&&seen.size===30};
 };
 try{
  const deadline=new Promise(resolve=>{timer=env.setTimeout(()=>{stopped=true;resolve({status:'timeout'});},8000);});
  const cancel=new Promise(resolve=>{abortHandler=()=>{stopped=true;resolve({status:'cancelled'});};signal?.addEventListener('abort',abortHandler,{once:true});});
  return await Promise.race([work(),deadline,cancel]);
 }catch{return {status:'failed'};}
 finally{stopped=true;env.clearTimeout(timer);signal?.removeEventListener('abort',abortHandler);try{encoder?.close();}catch{}try{decoder?.close();}catch{}chunks.length=0;}
}
