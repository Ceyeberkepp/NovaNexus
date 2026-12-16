// Opt-in laboratory: no camera, microphone, network, or live RTP changes.
export const labCodecs=Object.freeze({h264:'avc1.42001f',vp8:'vp8',vp9:'vp09.00.31.08',av1:'av01.0.05M.08'});
export async function runEncoderLab({codec='h264',acceleration='no-preference',signal,env=globalThis}={}){
 const Encoder=env.VideoEncoder,Frame=env.VideoFrame;
 if(!Object.hasOwn(labCodecs,codec)||!['no-preference','prefer-hardware','prefer-software'].includes(acceleration))throw Error('Invalid lab configuration');
 if(!Encoder?.isConfigSupported||!Frame||!env.document?.createElement)return {status:'unavailable'};
 if(signal?.aborted)return {status:'cancelled'};
 const config={codec:labCodecs[codec],width:640,height:360,bitrate:1000000,framerate:30,hardwareAcceleration:acceleration,latencyMode:'realtime'};
 let encoder,timer,abortHandler,outputs=0,bytes=0,error=null,expired=false;
 const clock=()=>env.performance.now();
 const work=async()=>{
  const support=await Encoder.isConfigSupported(config);
  if(expired||signal?.aborted)return {status:'cancelled'};
  if(!support.supported)return {status:'unsupported'};
  const canvas=env.document.createElement('canvas');canvas.width=config.width;canvas.height=config.height;
  const ctx=canvas.getContext('2d');if(!ctx)return {status:'unavailable'};
  encoder=new Encoder({output:chunk=>{outputs++;bytes+=chunk.byteLength;},error:e=>{error=e;}});
  encoder.configure(config);
  const start=clock();
  // 30 frames maximum; yield every frame, cap queued work.
  for(let i=0;i<30;i++){
   if(expired||signal?.aborted)return {status:'cancelled'};
   if(error)throw error;
   ctx.fillStyle='#172554';ctx.fillRect(0,0,640,360);
   ctx.fillStyle='#e0e7ff';ctx.fillRect(i*17,40+(i%5)*45,100,100);
   const frame=new Frame(canvas,{timestamp:Math.round(i*1000000/30),duration:33333});
   try{encoder.encode(frame,{keyFrame:i===0});}finally{frame.close();}
   if(encoder.encodeQueueSize>=4)await encoder.flush();
   await new Promise(resolve=>env.setTimeout(resolve,0));
  }
  await encoder.flush();if(error)throw error;
  const elapsedMs=clock()-start;
  return {status:'complete',codec,accelerationRequested:acceleration,width:640,height:360,submittedFrames:30,encodedChunks:outputs,bytes,elapsedMs,throughputFps:elapsedMs>0?outputs*1000/elapsedMs:null};
 };
 try{
  const deadline=new Promise(resolve=>{timer=env.setTimeout(()=>{expired=true;resolve({status:'timeout'});},5000);});
  const cancelled=new Promise(resolve=>{abortHandler=()=>{expired=true;resolve({status:'cancelled'});};signal?.addEventListener('abort',abortHandler,{once:true});});
  return await Promise.race([work(),deadline,cancelled]);
 }catch{return {status:'failed'};}
 finally{expired=true;env.clearTimeout(timer);signal?.removeEventListener('abort',abortHandler);try{encoder?.close();}catch{}}
}
