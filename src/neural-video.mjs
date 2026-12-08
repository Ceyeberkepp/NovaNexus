// Local-only ONNX super-resolution. The model and runtime are loaded from the
// application's own origin; no video or statistics are uploaded.
const root='/ai-video/';
let runtimePromise;
export async function loadNeuralRuntime(){
 if(!runtimePromise)runtimePromise=new Promise((resolve,reject)=>{
  if(globalThis.ort){resolve(globalThis.ort);return;}
  const script=document.createElement('script');
  script.src=root+'ort.webgpu.min.js';script.async=true;
  script.onload=()=>globalThis.ort?resolve(globalThis.ort):reject(Error('AI runtime unavailable'));
  script.onerror=()=>{script.remove();reject(Error('AI model/runtime not installed'));};
  document.head.append(script);
 }).catch(error=>{runtimePromise=null;throw error;});
 return runtimePromise;
}
export async function openNeuralSession(){
 const ort=await loadNeuralRuntime();
 ort.env.wasm.wasmPaths=root;
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
 // Require GPU rather than risking CPU/WASM inference freezing the UI.
 // The runtime itself may still initialize WASM for its orchestration.
 const model=root+'super-resolution-10.onnx';
 const options={graphOptimizationLevel:'all'};
 if(!navigator.gpu)throw Error('GPU inference is unavailable in this browser');
 const session=await ort.InferenceSession.create(model,{...options,executionProviders:['webgpu']});
 return {ort,session};
}
const clamp=n=>Math.max(0,Math.min(255,Math.round(n)));
export function luminanceInput(rgba,width,height){
 const out=new Float32Array(width*height);
 for(let i=0;i<out.length;i++){const j=i*4;out[i]=(.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2])/255;}
 return out;
}
// Upscale only luma (the model was trained on Y). RGB chroma comes from the
// original frame interpolated by the canvas, then replace its luminance.
export function reconstructLuminance(rgba,y){
 if(rgba.length!==y.length*4)throw Error('Unexpected AI model output dimensions');
 for(let i=0;i<y.length;i++){
  const j=i*4,r=rgba[j],g=rgba[j+1],b=rgba[j+2];
  const original=.299*r+.587*g+.114*b;
  const delta=clamp(y[i]*255)-original;
  rgba[j]=clamp(r+delta);rgba[j+1]=clamp(g+delta);rgba[j+2]=clamp(b+delta);rgba[j+3]=255;
 }
 return rgba;
}
export function eligibleNeuralFrame(width,height){
 // Never downsample an already HD camera for this experimental model.
 return Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&Math.max(width,height)<=640&&Math.min(width,height)<=360;
}
export async function enhanceFrame(engine,video,inputCanvas,outputCanvas){
 const w=video.videoWidth,h=video.videoHeight;
 if(!eligibleNeuralFrame(w,h))throw Error('AI enhancement is only for low-resolution video (360p or below)');
 inputCanvas.width=w;inputCanvas.height=h;
 const ctx=inputCanvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(video,0,0,w,h);
 const frame=ctx.getImageData(0,0,w,h);
 const input=new engine.ort.Tensor('float32',luminanceInput(frame.data,w,h),[1,1,h,w]);
 let result;
 try{
  result=await engine.session.run({[engine.session.inputNames[0]]:input});
  const y=result[engine.session.outputNames[0]];
  if(!y||y.dims.length!==4||y.dims[0]!==1||y.dims[1]!==1||y.dims[2]!==h*3||y.dims[3]!==w*3)throw Error('Model cannot process this camera resolution');
  const yd=await y.getData();
  const ow=w*3,oh=h*3;
  outputCanvas.width=ow;outputCanvas.height=oh;
  const out=outputCanvas.getContext('2d',{willReadFrequently:true});
  // Upscale the same snapshot, not the live video (which may have advanced).
  out.imageSmoothingQuality='high';out.drawImage(inputCanvas,0,0,ow,oh);
  const pixels=out.getImageData(0,0,ow,oh);
  reconstructLuminance(pixels.data,yd);
  out.putImageData(pixels,0,0);
 }finally{input.dispose?.();for(const value of Object.values(result||{}))value.dispose?.();}
}
