import React,{useEffect,useRef,useState} from 'react';
import {ParticipantTile,RoomAudioRenderer,TrackToggle,useTracks,useParticipants,useRoomContext,Chat} from '@livekit/components-react';
import {Track,RoomEvent,VideoQuality} from 'livekit-client';
import {Mic,Video,MonitorUp,MessageCircle,Users,MoreVertical,PhoneOff,Disc,X,Grid2X2,Activity,Maximize2,Minimize2} from 'lucide-react';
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
 const [cameraFill,setCameraFill]=useState(false);
 const [activeSpeakers,setActiveSpeakers]=useState(()=>room.activeSpeakers||[]);
 const [showDiagnostics,setShowDiagnostics]=useState(false);
 useEffect(()=>{
   const onSpeakers=speakers=>setActiveSpeakers([...(speakers||[])]);
   room.on(RoomEvent.ActiveSpeakersChanged,onSpeakers);
   setActiveSpeakers([...(room.activeSpeakers||[])]);
   return()=>room.off(RoomEvent.ActiveSpeakersChanged,onSpeakers);
 },[room]);
 const stage=selectStage(tracks,activeSpeakers,Track.Source.ScreenShare,Track.Source.Camera);
 // In small gallery calls prefer the highest published camera layer. The SFU
 // can still reduce delivery under congestion; do not force high layers in large calls.
 useEffect(()=>{
  const update=()=>{
   const small=room.remoteParticipants.size<=3;
   for(const p of room.remoteParticipants.values())for(const pub of p.trackPublications.values()){
    if(pub.source!==Track.Source.Camera||!pub.isSubscribed||typeof pub.setVideoQuality!=='function')continue;
    pub.setVideoQuality(small?VideoQuality.HIGH:VideoQuality.MEDIUM);
   }
  };
  const events=[RoomEvent.TrackSubscribed,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected];
  events.forEach(e=>room.on(e,update));update();
  return()=>events.forEach(e=>room.off(e,update));
 },[room]);
 const label=roomId||'Meeting';
 const leave=async()=>{try{await room.disconnect()}finally{onEnd?.()}};
 return <div className="nexus-conference-stage" data-camera-fit={cameraFill?'fill':'fit'} data-lk-theme="default">
   <header className="nexus-video-label"><span className="nexus-live-dot"/> {label} <span className="nexus-stage-count">{participants.length} participant{participants.length===1?'':'s'}</span></header>
   <div ref={stageRef} className={'nexus-video-area '+(drawer?'nexus-with-drawer':'')+(fullscreen?' nexus-fullscreen-share':'')}>
     {stage.mode==='screen'&&<button type="button" className="nexus-share-fullscreen-button" aria-label={fullscreen?'Exit shared screen fullscreen':'View shared screen fullscreen'} onClick={toggleFullscreen}>{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span>{fullscreen?'Exit fullscreen':'Fullscreen'}</span></button>}
     {fullscreenError&&<p role="alert" className="nexus-fullscreen-error">{fullscreenError}</p>}
     {stage.mode==='grid'&&<button type="button" className="nexus-camera-fit-toggle" aria-pressed={cameraFill} onClick={()=>setCameraFill(v=>!v)}>{cameraFill?'Fit video':'Fill video'}</button>}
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
   <footer className="nexus-float-toolbar" role="toolbar" aria-label="Meeting controls">
     <TrackToggle source={Track.Source.Microphone} showIcon={true} aria-label="Toggle microphone" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.Camera} showIcon={true} aria-label="Toggle camera" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.ScreenShare} showIcon={true} aria-label="Share screen" className="nexus-meeting-control"/>
     <MobileAudioOutput hiddenControl/>
     <span className="nexus-stage-toolbar-label" aria-live="polite">{stage.mode==='screen'?'Presenting screen':'Gallery view'}</span>
     <button aria-label="Call health and media diagnostics" title="Call health" aria-pressed={showDiagnostics} className={"nexus-meeting-control "+(showDiagnostics?"nexus-active":"")} onClick={()=>setShowDiagnostics(v=>!v)}><Activity size={18}/></button>
     <span className="nexus-control-divider"/>
     <button aria-label="Meeting chat" aria-pressed={drawer==='chat'} className={'nexus-meeting-control '+(drawer==='chat'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='chat'?'':'chat')}><MessageCircle size={19}/></button>
     <button aria-label="Participants" aria-pressed={drawer==='people'} className={'nexus-meeting-control '+(drawer==='people'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Users size={19}/></button>
     <button aria-label="More meeting options" className="nexus-meeting-control" onClick={()=>window.dispatchEvent(new Event('novanexus:meeting-more'))}><MoreVertical size={19}/></button>
     <button aria-label="End meeting" onClick={leave} className="nexus-end-call"><PhoneOff size={16}/><span>End</span></button>
   </footer>
 </div>;
}
