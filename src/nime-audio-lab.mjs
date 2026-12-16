// No microphone, audio playback, network, or live meeting changes.
export async function runAudioLab({channels=1,bitrate=32000,signal,env=globalThis}={}){
 if(![1,2].includes(channels)||![24000,32000,64000,96000].includes(bitrate))throw Error('Invalid audio lab configuration');
 const E=env.AudioEncoder,D=env.AudioDecoder,A=env.AudioData;
 if(!E?.isConfigSupported||!D?.isConfigSupported||!A)return {status:'unavailable'};
 if(signal?.aborted)return {status:'cancelled'};
 const rate=48000,block=960,blocks=50,config={codec:'opus',sampleRate:rate,numberOfChannels:channels,bitrate};
 let encoder,decoder,timer,abortHandler,stopped=false,failure=null,decoderConfig=null,bytes=0,decodedSamples=0,firstOutputMs=null,formatValid=true,firstTimestamp=null,lastEnd=null,discontinuities=0;
 const chunks=[];
 const clock=()=>env.performance.now();
 const yieldTask=()=>new Promise(resolve=>env.setTimeout(resolve,0));
 const work=async()=>{
  const supported=await E.isConfigSupported(config);
  if(stopped)return {status:'cancelled'};
  if(!supported.supported)return {status:'unsupported',stage:'encoder'};
  encoder=new E({output:(chunk,metadata)=>{
   if(stopped||failure)return;
   if(chunks.length>=100||bytes+chunk.byteLength>1024*1024){failure=Error('Output limit');return;}
   if(metadata?.decoderConfig){
    if(decoderConfig){failure=Error('Unexpected decoder configuration change');return;}
    decoderConfig={...metadata.decoderConfig};
    const description=decoderConfig.description;
    if(description)decoderConfig.description=ArrayBuffer.isView(description)?new Uint8Array(description.buffer,description.byteOffset,description.byteLength).slice():new Uint8Array(description).slice();
   }
   chunks.push(chunk);bytes+=chunk.byteLength;
  },error:e=>{failure=e;}});
  encoder.configure(config);
  const encodeStart=clock();
  for(let i=0;i<blocks;i++){
   if(stopped)return {status:'cancelled'};
   if(failure)throw failure;
   const data=new Float32Array(block*channels);
   for(let c=0;c<channels;c++)for(let j=0;j<block;j++)data[c*block+j]=0.2*Math.sin(2*Math.PI*(440+c*220)*(i*block+j)/rate);
   const frame=new A({format:'f32-planar',sampleRate:rate,numberOfFrames:block,numberOfChannels:channels,timestamp:i*20000,data});
   try{encoder.encode(frame);}finally{frame.close();}
   while(encoder.encodeQueueSize>=8&&!stopped&&!failure)await yieldTask();
   await yieldTask();
  }
  await encoder.flush();if(stopped)return {status:'cancelled'};if(failure)throw failure;
  const encodeMs=clock()-encodeStart;
  if(!chunks.length||!decoderConfig)return {status:'failed',stage:'bitstream'};
  encoder.close();encoder=null;
  const support=await D.isConfigSupported(decoderConfig);
  if(stopped)return {status:'cancelled'};
  if(!support.supported)return {status:'unsupported',stage:'decoder'};
  const decodeStart=clock();
  decoder=new D({output:frame=>{
   try{
    if(stopped)return;
    if(firstOutputMs===null)firstOutputMs=clock()-decodeStart;
    formatValid=formatValid&&frame.sampleRate===rate&&frame.numberOfChannels===channels&&Number.isFinite(frame.timestamp)&&Number.isInteger(frame.numberOfFrames)&&frame.numberOfFrames>0;
    if(firstTimestamp===null)firstTimestamp=frame.timestamp;
    if(lastEnd!==null&&Math.abs(frame.timestamp-lastEnd)>1000000/rate+1)discontinuities++;
    lastEnd=frame.timestamp+frame.numberOfFrames*1000000/rate;
    decodedSamples+=frame.numberOfFrames;
   }finally{frame.close();}
  },error:e=>{failure=e;}});
  decoder.configure(decoderConfig);
  for(const chunk of chunks){
   if(stopped)return {status:'cancelled'};if(failure)throw failure;
   decoder.decode(chunk);
   while(decoder.decodeQueueSize>=8&&!stopped&&!failure)await yieldTask();
   await yieldTask();
  }
  await decoder.flush();if(stopped)return {status:'cancelled'};if(failure)throw failure;
  const decodeMs=clock()-decodeStart;
  // Opus priming/padding may change sample counts. Report the observed delta,
  // rather than declaring sample-perfect reconstruction or perceptual quality.
  return {status:formatValid&&decodedSamples>0&&discontinuities===0?'complete':'incomplete',codec:'opus',sampleRate:rate,channels,targetBitrate:bitrate,submittedSamples:block*blocks,decodedSamples,sampleDelta:decodedSamples-block*blocks,encodedChunks:chunks.length,bytes,encodeMs,decodeMs,firstOutputMs,firstTimestamp,discontinuities,formatValid};
 };
 try{
  const deadline=new Promise(resolve=>{timer=env.setTimeout(()=>{stopped=true;resolve({status:'timeout'});},8000);});
  const cancel=new Promise(resolve=>{abortHandler=()=>{stopped=true;resolve({status:'cancelled'});};signal?.addEventListener('abort',abortHandler,{once:true});});
  return await Promise.race([work(),deadline,cancel]);
 }catch{return {status:'failed'};}
 finally{stopped=true;env.clearTimeout(timer);signal?.removeEventListener('abort',abortHandler);try{encoder?.close();}catch{}try{decoder?.close();}catch{}chunks.length=0;}
}
