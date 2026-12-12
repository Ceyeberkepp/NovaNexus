import {useEffect} from 'react';
import {useRoomContext} from '@livekit/components-react';
import {Track} from 'livekit-client';
import {audioReceiveCounters,audioDistress,audioGuardStep} from './audio-congestion.mjs';

// A bounded receive-video relief window when incoming speech shows actual
// loss/concealment. Never mute speech, change ICE, or touch screen sharing.
// The existing stage owns quality requests and restores its normal ceiling.
export default function AudioCongestionGuard(){
 const room=useRoomContext();
 useEffect(()=>{
  let dead=false,busy=false,state=null,active=false;
  const history=new Map();
  const emit=value=>{if(active===value)return;active=value;window.dispatchEvent(new CustomEvent('novanexus:audio-relief',{detail:value}));};
  async function sample(){
   if(dead||busy)return;
   if(room.state!=='connected'||document.visibilityState!=='visible'){history.clear();state=null;emit(false);return;}
   busy=true;
   try{
    const seen=new Set();let known=false,bad=false;
    for(const p of room.remoteParticipants.values()){
     const pub=p.getTrackPublication(Track.Source.Microphone),track=pub?.track;
     if(!track||pub.isMuted||!pub.isSubscribed)continue;
     seen.add(track);
     let counters;try{counters=audioReceiveCounters(await track.getRTCStatsReport?.());}catch{continue;}
     if(dead)return;
     const result=audioDistress(history.get(track),counters);history.set(track,counters);
     if(result!==null){known=true;bad||=result;}
    }
    for(const track of history.keys())if(!seen.has(track))history.delete(track);
    if(dead)return;
    state=audioGuardStep(state,known?bad:null,Date.now());emit(state.until>Date.now());
   }finally{busy=false;}
  }
  const timer=setInterval(sample,2000);
  return()=>{dead=true;clearInterval(timer);emit(false);};
 },[room]);
 return null;
}
