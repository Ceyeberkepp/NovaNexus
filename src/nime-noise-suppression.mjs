// Experimental DSP baseline, not a trained AI model or production audio filter.
// 48 kHz mono/stereo planar PCM, 20 ms blocks. Per-channel noise estimates.
const N=256,H=128;
function fft(re,im,inverse=false){
 for(let i=1,j=0;i<N;i++){
  let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
  if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
 }
 for(let len=2;len<=N;len*=2){
  const a=(inverse?2:-2)*Math.PI/len;
  for(let i=0;i<N;i+=len)for(let j=0;j<len/2;j++){
   const c=Math.cos(a*j),s=Math.sin(a*j),k=i+j,l=k+len/2;
   const r=re[l]*c-im[l]*s,v=re[l]*s+im[l]*c;
   re[l]=re[k]-r;im[l]=im[k]-v;re[k]+=r;im[k]+=v;
  }
 }
 if(inverse)for(let i=0;i<N;i++){re[i]/=N;im[i]/=N;}
}
export function createNoiseSuppressor({channels=1,strength=0.8}={}){
 if(![1,2].includes(channels)||!Number.isFinite(strength)||strength<0||strength>1)throw Error('Invalid noise suppression configuration');
 const size=960,window=Float64Array.from({length:N},(_,i)=>Math.sin(Math.PI*(i+.5)/N));
 const states=Array.from({length:channels},()=>({input:[],output:Array(N).fill(0),overlap:new Float64Array(H),noise:new Float64Array(N/2+1),calibrated:0}));
 let blocks=0,calibrationBlocks=0;
 function process(pcm,{noiseOnly=false}={}){
  if(!(pcm instanceof Float32Array)||pcm.length!==size*channels||typeof noiseOnly!=='boolean')throw Error('Invalid PCM block');
  const out=new Float32Array(pcm.length);
  for(let c=0;c<channels;c++){
   const st=states[c];
   for(let i=0;i<size;i++){const v=pcm[c*size+i];st.input.push(Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0);}
   while(st.input.length>=N){
    const re=Float64Array.from({length:N},(_,i)=>st.input[i]*window[i]),im=new Float64Array(N);
    fft(re,im);
    for(let k=0;k<=N/2;k++){
     const power=re[k]*re[k]+im[k]*im[k];
     if(noiseOnly)st.noise[k]=st.calibrated===0?power:0.9*st.noise[k]+0.1*power;
     const gain=st.calibrated&&!noiseOnly?Math.max(0.12,Math.sqrt(Math.max(0,1-strength*st.noise[k]/Math.max(power,1e-12)))):1;
     re[k]*=gain;im[k]*=gain;
     if(k>0&&k<N/2){re[N-k]*=gain;im[N-k]*=gain;}
    }
    if(noiseOnly)st.calibrated++;
    fft(re,im,true);
    for(let i=0;i<H;i++){st.output.push(st.overlap[i]+re[i]*window[i]);st.overlap[i]=re[i+H]*window[i+H];}
    st.input.splice(0,H);
   }
   for(let i=0;i<size;i++){const v=st.output.length?st.output.shift():0;out[c*size+i]=Math.max(-1,Math.min(1,v));}
  }
  blocks++;if(noiseOnly)calibrationBlocks++;
  return out;
 }
 return {process,report:()=>({blocks,calibrationBlocks,calibrated:states.every(s=>s.calibrated>0),algorithm:'spectral-subtraction-dsp',windowSamples:N,algorithmicDelaySamples:N})};
}
