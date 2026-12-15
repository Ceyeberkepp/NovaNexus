import {useEffect,useRef,useState} from 'react';
import {callTonePattern} from './call-tones.mjs';

// Keep a single unlocked context for the mounted notification listener.
// Creating a new context after asynchronous call signaling loses activation.
export function useCallTones(kind,enabled) {
 const context=useRef(null),wake=useRef(null);
 const [blocked,setBlocked]=useState(false);
 useEffect(()=>{
  let disposed=false;
  const unlock=()=>{
   if(disposed)return;
   try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    if(!context.current||context.current.state==='closed')context.current=new AC();
    const ctx=context.current;
    if(ctx.state!=='running')void ctx.resume().then(()=>{if(!disposed&&ctx.state==='running'){setBlocked(false);wake.current?.();}}).catch(()=>{});
    else wake.current?.();
   }catch{}
  };
  // iOS touch activation occurs on touchend/pointerup, not pointerdown.
  window.addEventListener('touchend',unlock,true);
  window.addEventListener('pointerup',unlock,true);
  window.addEventListener('pointerdown',unlock,true);
  window.addEventListener('click',unlock,true);
  window.addEventListener('keydown',unlock,true);
  return()=>{disposed=true;window.removeEventListener('touchend',unlock,true);window.removeEventListener('pointerup',unlock,true);window.removeEventListener('pointerdown',unlock,true);window.removeEventListener('click',unlock,true);window.removeEventListener('keydown',unlock,true);context.current?.close().catch(()=>{});context.current=null;};
 },[]);
 useEffect(()=>{
  if(!enabled||!kind){setBlocked(false);return;}
  let stopped=false,last=-Infinity;
  const nodes=new Set();
  const pattern=callTonePattern(kind);
  const ring=()=>{
   const ctx=context.current;
   if(stopped)return;
   if(!ctx||ctx.state!=='running'){setBlocked(true);return;}
   setBlocked(false);
   if(ctx.currentTime-last<pattern.period/1000-.1)return;
   last=ctx.currentTime;
   for(const [offset,length,freq,volume] of pattern.notes){
    const start=ctx.currentTime+.025+offset;
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='sine';osc.frequency.value=freq;
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(volume,start+.018);
    gain.gain.exponentialRampToValueAtTime(.001,start+length);
    gain.gain.linearRampToValueAtTime(0,start+length+.01);
    osc.connect(gain);gain.connect(ctx.destination);
    nodes.add(osc);osc.onended=()=>{nodes.delete(osc);osc.disconnect();gain.disconnect();};
    osc.start(start);osc.stop(start+length+.02);
   }
  };
  wake.current=ring;
  try{if(!context.current){const AC=window.AudioContext||window.webkitAudioContext;if(AC)context.current=new AC();}const ctx=context.current;if(ctx?.state!=='running')ctx?.resume().then(ring).catch(()=>{});ring();}catch{setBlocked(true);}
  const timer=setInterval(ring,pattern.period);
  const visible=()=>{if(document.visibilityState==='visible')ring();};
  document.addEventListener('visibilitychange',visible);
  return()=>{stopped=true;wake.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',visible);for(const osc of nodes)try{osc.stop();}catch{};nodes.clear();};
 },[kind,enabled]);
 return blocked;
}
