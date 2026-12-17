// Experimental conventional DSP, not neural AI. RGBA synthetic/offline frames only.
// Preserve alpha, avoid cross-stream history, and cap allocations at 4K.
export function createVideoEnhancer({width,height,denoise=0.35,detail=0.15}={}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>3840||height>2160||![denoise,detail].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid enhancement configuration');
 const n=width*height;
 let previous=null,frames=0;
 const clamp=v=>Math.max(0,Math.min(255,v));
 function process(rgba){
  if(!(rgba instanceof Uint8ClampedArray)||rgba.length!==n*4)throw Error('Invalid RGBA frame');
  const luma=new Float32Array(n),filtered=new Float32Array(n),out=new Uint8ClampedArray(rgba.length);
  for(let i=0;i<n;i++){
   const k=i*4;
   luma[i]=.2126*rgba[k]+.7152*rgba[k+1]+.0722*rgba[k+2];
   const delta=previous?Math.abs(luma[i]-previous[i]):255;
   // Fade temporal blending out at moving edges to limit ghosting.
   const weight=previous?denoise*Math.max(0,1-delta/20):0;
   filtered[i]=luma[i]*(1-weight)+(previous?previous[i]*weight:0);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const i=y*width+x,k=i*4,v=filtered[i];
   const left=filtered[x?i-1:i],right=filtered[x+1<width?i+1:i];
   const up=filtered[y?i-width:i],down=filtered[y+1<height?i+width:i];
   const edge=v-(left+right+up+down)/4;
   const correction=Math.max(-12,Math.min(12,edge*detail));
   const change=v-luma[i]+correction;
   out[k]=clamp(rgba[k]+change);out[k+1]=clamp(rgba[k+1]+change);out[k+2]=clamp(rgba[k+2]+change);out[k+3]=rgba[k+3];
  }
  previous=filtered;frames++;return out;
 }
 function reset(){previous=null;frames=0;}
 return {process,reset,report:()=>({frames,width,height,denoise,detail,algorithm:'motion-gated-luma-dsp'})};
}
