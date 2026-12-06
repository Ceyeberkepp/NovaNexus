import React,{useEffect,useRef,useState} from 'react';
import {ParticipantTile,RoomAudioRenderer,TrackToggle,useTracks,useParticipants,useRoomContext,Chat} from '@livekit/components-react';
import {Track,RoomEvent,VideoQuality} from 'livekit-client';
import {Mic,Video,MonitorUp,MessageCircle,Users,MoreVertical,PhoneOff,Disc,X,Grid2X2,Maximize2,Minimize2} from 'lucide-react';
import MeetingDiagnostics from './MeetingDiagnostics';
import {selectStage} from './meeting-stage.mjs';
import MobileAudioOutput from './MobileAudioOutput';
import './conference.css';

// All participant tiles come from authenticated LiveKit tracks, never demo state.
export default function ConferenceStage({roomId,onEnd}){
 const room=useRoomContext();
 const stageRef=useRef(null);
 const [fullscreen,setFullscreen]=useState(false);
 const [fullscreenError,setFullscreenError]=useState('');
 useEffect(()=>{const update=()=>setFullscreen(document.fullscreenElement===stageRef.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update)},[]);
 async function toggleFullscreen(){
  setFullscreenError('');
  try{
   if(document.fullscreenElement){await document.exitFullscreen();return;}
   if(!stageRef.current?.requestFullscreen)throw new Error('Fullscreen is unavailable in this browser. Rotate your phone to landscape.');
   await stageRef.current.requestFullscreen();
   // Orientation locking is optional and may require fullscreen and user permission.
   try{await screen.orientation?.lock?.('landscape')}catch{}
  }catch(e){setFullscreenError(e?.message||'Fullscreen is unavailable. Rotate your phone to landscape.');}
 }

 const tracks=useTracks([{source:Track.Source.Camera,withPlaceholder:true},{source:Track.Source.ScreenShare,withPlaceholder:false}]);
 const participants=useParticipants();
 const [drawer,setDrawer]=useState('');
 const [mobileMore,setMobileMore]=useState(false);
 const [cameraFit,setCameraFit]=useState('fit');
 const [activeSpeakers,setActiveSpeakers]=useState(()=>room.activeSpeakers||[]);
 const [showDiagnostics,setShowDiagnostics]=useState(false);
 useEffect(()=>{const open=()=>setShowDiagnostics(true);window.addEventListener('novanexus:call-health',open);return()=>window.removeEventListener('novanexus:call-health',open)},[]);
 useEffect(()=>{
   const onSpeakers=speakers=>setActiveSpeakers([...(speakers||[])]);
   room.on(RoomEvent.ActiveSpeakersChanged,onSpeakers);
   setActiveSpeakers([...(room.activeSpeakers||[])]);
   return()=>room.off(RoomEvent.ActiveSpeakersChanged,onSpeakers);
 },[room]);
 const stage=selectStage(tracks,activeSpeakers,Track.Source.ScreenShare,Track.Source.Camera);
 // Mobile receivers start at medium and promote only after sustained healthy delivery.
 useEffect(()=>{
  const mobile=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const states=new Map();let busy=false,disposed=false;
  const update=()=>{
   const small=room.remoteParticipants.size<=3;
   const active=new Set();
   for(const p of room.remoteParticipants.values())for(const pub of p.trackPublications.values()){
    if(pub.source!==Track.Source.Camera||!pub.isSubscribed||typeof pub.setVideoQuality!=='function')continue;
    active.add(pub);
    if(!mobile){pub.setVideoQuality(small?VideoQuality.HIGH:VideoQuality.MEDIUM);continue;}
    if(!states.has(pub)){states.set(pub,{tier:VideoQuality.MEDIUM,good:0,bad:0,prev:null});pub.setVideoQuality(VideoQuality.MEDIUM);}
   }
   for(const pub of states.keys())if(!active.has(pub))states.delete(pub);
  };
  async function sample(){
   if(busy||disposed||!mobile)return;
   if(room.state!=='connected'||document.visibilityState!=='visible'){for(const s of states.values()){s.prev=null;s.good=0;s.bad=0;}return;}
   busy=true;
   try{
    for(const [pub,s] of states){
     const track=pub.track;
     if(!track||pub.isMuted){s.prev=null;s.good=0;s.bad=0;continue;}
     let report;try{report=await track.getRTCStatsReport?.();}catch{continue;}
     if(disposed||!states.has(pub)||pub.track!==track||!report)continue;
     let packets=0,lost=0,frames=0,found=false;
     report.forEach(v=>{if(v.type==='inbound-rtp'&&(v.kind==='video'||v.mediaType==='video')&&Number.isFinite(v.packetsReceived)&&Number.isFinite(v.framesDecoded)){packets+=v.packetsReceived;lost+=Math.max(0,v.packetsLost||0);frames+=v.framesDecoded;found=true;}});
     if(!found)continue;
     const prev=s.prev;s.prev={track,packets,lost,frames};
     if(!prev||prev.track!==track||packets<prev.packets||frames<prev.frames||lost<prev.lost)continue;
     const received=packets-prev.packets,missing=lost-prev.lost,decoded=frames-prev.frames;
     const bad=decoded===0||(received+missing>0&&missing/(received+missing)>.05);
     s.bad=bad?s.bad+1:0;s.good=bad?0:s.good+1;
     let next=s.tier;
     if(s.bad>=2)next=s.tier===VideoQuality.HIGH?VideoQuality.MEDIUM:VideoQuality.LOW;
     else if(s.good>=8)next=s.tier===VideoQuality.LOW?VideoQuality.MEDIUM:room.remoteParticipants.size<=3?VideoQuality.HIGH:VideoQuality.MEDIUM;
     if(next!==s.tier){pub.setVideoQuality(next);s.tier=next;s.good=0;s.bad=0;s.prev=null;}
    }
   }finally{busy=false;}
  }
  const events=[RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected];
  events.forEach(e=>room.on(e,update));update();
  const timer=mobile?setInterval(()=>{sample().catch(()=>{});},4000):null;
  return()=>{disposed=true;if(timer)clearInterval(timer);events.forEach(e=>room.off(e,update));};
 },[room]);
 useEffect(()=>{const open=()=>setShowDiagnostics(true);window.addEventListener('novanexus:call-health',open);return()=>window.removeEventListener('novanexus:call-health',open)},[]);
 const leave=async()=>{try{await room.disconnect()}finally{onEnd?.()}};
 return <div className="nexus-conference-stage" data-camera-fit={cameraFit} data-lk-theme="default">
   <div ref={stageRef} className={'nexus-video-area '+(drawer?'nexus-with-drawer':'')+(fullscreen?' nexus-fullscreen-share':'')}>
     {stage.mode==='screen'&&<button type="button" className="nexus-share-fullscreen-button" aria-label={fullscreen?'Exit shared screen fullscreen':'View shared screen fullscreen'} onClick={toggleFullscreen}>{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span>{fullscreen?'Exit fullscreen':'Fullscreen'}</span></button>}
     {fullscreenError&&<p role="alert" className="nexus-fullscreen-error">{fullscreenError}</p>}
     <div className="nexus-stage-layout" data-stage-mode={stage.mode}>
       {stage.mode==='screen'&&<div className="nexus-primary-stage" aria-label="Shared screen in main view">
         {stage.main?<ParticipantTile key={`${stage.main.participant?.identity||'participant'}:${stage.main.source}`} trackRef={stage.main}/>:<div className="nexus-stage-empty">Waiting for participants to connect…</div>}
         <div className="nexus-stage-mode-label">Screen sharing</div>
       </div>}
       {stage.filmstrip.length>0&&<div className={stage.mode==='grid'?'nexus-camera-grid':'nexus-stage-filmstrip'} aria-label="Participant cameras">
         {stage.filmstrip.map(track=><div className={stage.mode==='grid'?'nexus-camera-grid-tile':'nexus-stage-thumbnail'} key={`${track.participant?.identity||track.participant?.sid||'participant'}:${track.source}`}><ParticipantTile trackRef={track}/></div>)}
       </div>}
     </div>
     <RoomAudioRenderer/>
   </div>
   {drawer&&<aside className="nexus-meeting-drawer">
     <div className="nexus-drawer-head"><h2>{drawer==='chat'?'Meeting Chat':'Participants'}</h2><button aria-label="Close meeting panel" onClick={()=>setDrawer('')}><X size={18}/></button></div>
     {drawer==='chat'?<div className="nexus-real-chat"><Chat/></div>:<div className="nexus-real-roster">{participants.map(p=><div key={p.sid||p.identity} className="nexus-roster-person"><span className="nexus-roster-avatar">{String(p.name||p.identity||'?').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase()}</span><div><strong>{p.name||p.identity||'Member'}</strong><p>{p.isLocal?'You':'Connected'}</p></div></div>)}</div>}
   </aside>}
   <MeetingDiagnostics room={room} expanded={showDiagnostics} onClose={()=>setShowDiagnostics(false)}/>
   {mobileMore&&<div className="nexus-mobile-more-panel" role="group" aria-label="Additional meeting controls">
     <TrackToggle source={Track.Source.ScreenShare} showIcon={true} aria-label="Share screen" className="nexus-meeting-control"/>
     <button onClick={()=>{setDrawer(d=>d==='chat'?'':'chat');setMobileMore(false)}}>Chat</button>
     <button onClick={()=>{setDrawer(d=>d==='people'?'':'people');setMobileMore(false)}}>Participants</button>
     <button onClick={()=>setCameraFit(v=>v==='fit'?'fill':'fit')}>Camera: {cameraFit}</button>
     <button onClick={()=>{setMobileMore(false);window.dispatchEvent(new Event('novanexus:meeting-more'))}}>Settings</button>
   </div>}
   <footer className="nexus-float-toolbar" role="toolbar" aria-label="Meeting controls">
     <TrackToggle source={Track.Source.Microphone} showIcon={true} aria-label="Toggle microphone" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.Camera} showIcon={true} aria-label="Toggle camera" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.ScreenShare} showIcon={true} aria-label="Share screen" className="nexus-meeting-control nexus-desktop-secondary"/>
     <MobileAudioOutput hiddenControl/>
     <span className="nexus-stage-toolbar-label" aria-live="polite">{stage.mode==='screen'?'Presenting screen':'Gallery view'}</span>
     <span className="nexus-control-divider"/>
     <button aria-label="Meeting chat" aria-pressed={drawer==='chat'} className={'nexus-meeting-control nexus-desktop-secondary '+(drawer==='chat'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='chat'?'':'chat')}><MessageCircle size={19}/></button>
     <button aria-label="Participants" aria-pressed={drawer==='people'} className={'nexus-meeting-control nexus-desktop-secondary '+(drawer==='people'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Users size={19}/></button>
     <button aria-label="More meeting options" className="nexus-meeting-control nexus-desktop-secondary" onClick={()=>window.dispatchEvent(new Event('novanexus:meeting-more'))}><MoreVertical size={19}/></button>
     <button aria-label="More mobile meeting controls" aria-expanded={mobileMore} className="nexus-meeting-control nexus-mobile-more-toggle" onClick={()=>setMobileMore(v=>!v)}><MoreVertical size={19}/></button>
     <button aria-label="End meeting" onClick={leave} className="nexus-end-call"><PhoneOff size={16}/><span>End</span></button>
   </footer>
 </div>;
}
