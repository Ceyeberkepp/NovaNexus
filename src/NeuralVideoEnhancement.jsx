import React,{useEffect,useRef,useState} from 'react';
import {eligibleNeuralFrame,enhanceFrame,openNeuralSession} from './neural-video.mjs';

// One remote camera only. No media track replacement, no outgoing processing,
// no changes to the encoder. Video underneath is never stopped or hidden.
export default function NeuralVideoEnhancement({enabled,muted}){
 const marker=useRef(null);
 const [status,setStatus]=useState('Waiting for low-resolution video');
 useEffect(()=>{
  if(!enabled||muted)return;
  if(!navigator.gpu){setStatus('GPU unavailable; using live video');return;}
  const parent=marker.current?.parentElement;
  if(!parent)return;
  let disposed=false,engine=null,initializing=false,running=false,halted=false,slow=0,shownAt=0,lastTime=-1,lastVideo=null;
  const input=document.createElement('canvas'),output=document.createElement('canvas'),visible=document.createElement('canvas');
  visible.className='nexus-neural-video';visible.hidden=true;visible.setAttribute('aria-hidden','true');
  const hide=()=>{visible.hidden=true;shownAt=0;};
  const message=value=>{if(!disposed)setStatus(value);};
  const release=()=>{const active=engine;engine=null;if(active)Promise.resolve(active.session.release()).catch(()=>{});};
  async function tick(){
   if(disposed)return;
   if(shownAt&&performance.now()-shownAt>120)hide();
   if(halted||running||initializing)return;
   const video=parent.querySelector('.lk-participant-tile video');
   const tile=video?.closest('.lk-participant-tile');
   if(!video||!tile||tile.dataset.lkVideoMuted==='true'||document.visibilityState!=='visible'||video.paused||video.readyState<2){hide();return;}
   if(lastVideo!==video){hide();lastVideo=video;lastTime=-1;tile.appendChild(visible);}
   if(!eligibleNeuralFrame(video.videoWidth,video.videoHeight)){hide();message('HD video: AI not needed');return;}
   if(video.currentTime===lastTime)return;
   if(!engine){
    initializing=true;message('Loading local AI model…');
    try{const created=await openNeuralSession();if(disposed){await created.session.release();return;}engine=created;}
    catch{halted=true;hide();message('AI model unavailable; using live video');}
    finally{initializing=false;}
    return;
   }
   running=true;lastTime=video.currentTime;
   const started=performance.now();
   try{
    await enhanceFrame(engine,video,input,output);
    if(disposed)return;
    const duration=performance.now()-started;
    if(duration>65){hide();if(++slow>=3){halted=true;message('AI too slow on this device; using live video');}return;}
    slow=0;
    if(video!==lastVideo||parent.querySelector('.lk-participant-tile video')!==video||tile.dataset.lkVideoMuted==='true'||document.visibilityState!=='visible'){hide();return;}
    visible.width=output.width;visible.height=output.height;
    visible.getContext('2d').drawImage(output,0,0);
    shownAt=performance.now();visible.hidden=false;message('AI enhanced · local view');
   }catch{halted=true;hide();message('AI unsupported for this stream; using live video');}
   finally{running=false;if(disposed||halted)release();}
  }
  const timer=setInterval(tick,33);
  const visibility=()=>{if(document.visibilityState!=='visible')hide();};
  document.addEventListener('visibilitychange',visibility);
  return()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',visibility);hide();visible.remove();if(!running)release();};
 },[enabled,muted]);
 if(!enabled||muted)return null;
 return <span ref={marker} className="nexus-neural-status" role="status">{status}</span>;
}
