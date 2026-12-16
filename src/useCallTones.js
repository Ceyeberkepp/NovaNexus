import {useCallback,useEffect,useRef,useState} from 'react';
import {callTonePattern} from './call-tones.mjs';

// Reuse the audio context across asynchronous signaling and mute/unmute.
export function useCallTones(kind,enabled) {
 const context=useRef(null),wake=useRef(null),active=useRef(false);
 const [blocked,setBlocked]=useState(false);
 const unlock=useCallback(()=>{
  try {
   const AC=window.AudioContext||window.webkitAudioContext;
   if(!AC){if(active.current)setBlocked(true);return;}
   if(!context.current||context.current.state==='closed')context.current=new AC();
   const ctx=context.current;
   const ready=()=>{if(context.current!==ctx)return;if(ctx.state==='running'){setBlocked(false);wake.current?.();}else if(active.current)setBlocked(true);};
   // Execute resume synchronously in the initiating click/touch handler.
   if(ctx.state!=='running')void ctx.resume().then(ready).catch(()=>{if(active.current)setBlocked(true)});
   else ready();
  }catch{if(active.current)setBlocked(true)}
 },[]);
 useEffect(()=>{
  const events=['touchend','pointerup','click','keydown'];
  for(const name of events)window.addEventListener(name,unlock,true);
  return()=>{for(const name of events)window.removeEventListener(name,unlock,true);const ctx=context.current;context.current=null;if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{});};
 },[unlock]);
 useEffect(()=>{
  active.current=!!(enabled&&kind);
  if(!active.current){setBlocked(false);return;}
  let stopped=false,last=-Infinity,lastContext=null;
  const nodes=new Set(),pattern=callTonePattern(kind);
  const ring=()=>{
   if(stopped)return;
   const ctx=context.current;
   if(!ctx||ctx.state!=='running'){setBlocked(true);return;}
   if(ctx!==lastContext){last=-Infinity;lastContext=ctx;}
   setBlocked(false);
   if(ctx.currentTime-last<pattern.period/1000-.1)return;
   last=ctx.currentTime;
   try{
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
   }catch{setBlocked(true)}
  };
  wake.current=ring;
  unlock();
  ring();
  const timer=setInterval(ring,pattern.period);
  const visible=()=>{if(document.visibilityState==='visible')unlock();};
  document.addEventListener('visibilitychange',visible);
  return()=>{stopped=true;active.current=false;wake.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',visible);for(const osc of nodes)try{osc.stop();}catch{}nodes.clear();};
 },[kind,enabled,unlock]);
 return {blocked,unlock};
}
