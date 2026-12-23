import React,{useEffect,useState} from 'react';
import {Track} from 'livekit-client';
import {speechCounters,speechInterval,speechHealthStep} from './audio-connection-health.mjs';

const empty={status:'unknown',bad:0,good:0,measured:0};
export default function SpeechConnectionHealth({room}){
 const [reading,setReading]=useState({health:empty,samples:[],eligible:0});
 useEffect(()=>{
  let stopped=false,busy=false,health=empty;
  const previous=new Map();
  const reset=()=>{previous.clear();health=empty;if(!stopped)setReading({health,samples:[],eligible:0});};
  async function sample(){
   if(stopped||busy)return;
   if(room.state!=='connected'||document.visibilityState!=='visible'){reset();return;}
   busy=true;
   try{
    const tracks=[...room.remoteParticipants.values()].map(p=>p.getTrackPublication(Track.Source.Microphone)).filter(pub=>pub?.track&&pub.isSubscribed&&!pub.isMuted);
    // Limit sampling overhead in large calls. Active speakers first, then
    // current subscribed tracks; no publication or subscription is modified.
    const speakers=new Set((room.activeSpeakers||[]).map(p=>p.getTrackPublication(Track.Source.Microphone)?.track));
    tracks.sort((a,b)=>Number(speakers.has(b.track))-Number(speakers.has(a.track)));
    const selected=tracks.slice(0,8);
    const seen=new Set(selected.map(p=>p.track));
    const samples=await Promise.all(selected.map(async pub=>{
     const track=pub.track;
     try{
      const current=speechCounters(await track.getRTCStatsReport?.());
      if(stopped||pub.track!==track||pub.isMuted||!pub.isSubscribed)return null;
      const measurement=speechInterval(previous.get(track),current);
      previous.set(track,current);return measurement;
     }catch{previous.delete(track);return null;}
    }));
    if(stopped)return;
    if(room.state!=='connected'||document.visibilityState!=='visible'){reset();return;}
    for(const track of previous.keys())if(!seen.has(track))previous.delete(track);
    health=speechHealthStep(health,samples);setReading({health,samples:samples.filter(Boolean),eligible:tracks.length});
   }finally{busy=false;}
  }
  const timer=setInterval(sample,3000);
  void sample();
  return()=>{stopped=true;clearInterval(timer);previous.clear();};
 },[room]);
 const max=k=>{const values=reading.samples.map(s=>s[k]).filter(Number.isFinite);return values.length?Math.max(...values):null;};
 const pct=v=>v===null?'Unavailable':(v*100).toFixed(1)+'%';
 const jitter=max('jitterMs');
 const status={unknown:'Awaiting measurable speech',checking:'Checking speech quality',stable:'No sustained distress in sampled speech',degraded:'Incoming speech may be breaking up'}[reading.health.status];
 return <section className="rounded-lg border border-zinc-700 p-3" aria-label="Incoming speech connection health">
  <strong>Incoming speech connection</strong>
  <p role="status" className={reading.health.status==='degraded'?'text-amber-300 font-semibold':'text-zinc-300'}>{status}</p>
  <p>Measured microphone streams: {reading.health.measured} of {reading.eligible} subscribed and unmuted (up to 8 sampled).</p>
  <p>Worst recent interval: packet loss {pct(max('loss'))} · concealment {pct(max('concealment'))} · jitter {jitter===null?'Unavailable':Math.round(jitter)+' ms'}</p>
  {reading.health.status==='degraded'&&<p className="text-amber-300">Try turning your camera off temporarily using the meeting camera button. Keep your microphone on when speaking. This is observed incoming audio distress, not proof that your own network is the cause.</p>}
  <p className="text-zinc-400">Works with cameras off. Read-only measurements, no automatic media changes. Outgoing speech is not measured here.</p>
 </section>;
}
