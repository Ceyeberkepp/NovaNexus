// Experimental PCM-domain concealment, not Opus native PLC or FEC.
// One planar Float32 block per 20 ms slot at 48 kHz. No live audio integration.
export function createPcmConcealment({channels=1}={}){
 if(![1,2].includes(channels))throw Error('Invalid channel count');
 const size=960,fade=240;
 let last=null,tail=new Float32Array(channels),lossRun=0;
 const counts={received:0,concealed:0,silent:0,holds:0};
 const clean=x=>Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
 function process(kind,pcm){
  if(!['packet','missing','hold'].includes(kind))throw Error('Invalid slot');
  const out=new Float32Array(size*channels);
  if(kind==='packet'){
   if(!(pcm instanceof Float32Array)||pcm.length!==out.length)throw Error('Invalid PCM block');
   for(let i=0;i<out.length;i++)out[i]=clean(pcm[i]);
   last=out.slice();
   if(lossRun){
    for(let c=0;c<channels;c++)for(let j=0;j<fade;j++){
     const t=(j+1)/fade;
     out[c*size+j]=tail[c]*(1-t)+out[c*size+j]*t;
    }
   }
   lossRun=0;counts.received++;
  }else{
   if(kind==='hold')counts.holds++;else counts.concealed++;
   lossRun=Math.min(4,lossRun+1);
   if(last&&lossRun<=3){
    const startGain=Math.pow(0.5,lossRun-1),endGain=lossRun===3?0:startGain*0.5;
    for(let c=0;c<channels;c++){
     for(let j=0;j<size;j++){
      const t=j/(size-1);
      const repeated=last[c*size+j]*(startGain+(endGain-startGain)*t);
      const blend=Math.min(1,(j+1)/fade);
      out[c*size+j]=tail[c]*(1-blend)+repeated*blend;
     }
    }
   }else counts.silent++;
  }
  for(let c=0;c<channels;c++)tail[c]=out[c*size+size-1];
  return out;
 }
 function reset(){last=null;tail.fill(0);lossRun=0;for(const k of Object.keys(counts))counts[k]=0;}
 return {process,reset,report:()=>({...counts,consecutiveLossSlots:lossRun})};
}
