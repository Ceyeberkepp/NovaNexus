import React,{useEffect,useRef,useState} from 'react';
import {ParticipantTile,RoomAudioRenderer,TrackToggle,useTracks,useParticipants,useRoomContext,Chat} from '@livekit/components-react';
import {Track,RoomEvent,VideoQuality} from 'livekit-client';
import {Mic,Video,MonitorUp,MessageCircle,Users,MoreVertical,PhoneOff,Disc,X,Grid2X2,Maximize2,Minimize2,Hand} from 'lucide-react';
import MeetingDiagnostics from './MeetingDiagnostics';
import {selectStage} from './meeting-stage.mjs';
import {receiverCounters,receiverInterval,receiverQualityStep} from './media-quality.mjs';
import MobileAudioOutput from './MobileAudioOutput';
import {profileImage,avatarInitials,workspaceParticipantIds} from './meeting-avatars.mjs';
import './conference.css';

// All participant tiles come from authenticated LiveKit tracks, never demo state.
function ProfileAvatar({name,src,className}){
 const image=profileImage(src);
 const [failed,setFailed]=useState('');
 return <span className={className} aria-hidden="true">{image&&failed!==image?<img src={image} alt="" onError={()=>setFailed(image)} draggable={false}/>:<span>{avatarInitials(name)}</span>}</span>;
}
function useMeetingAvatars(participants,user){
 const [photos,setPhotos]=useState({});
 const ids=workspaceParticipantIds(participants,user?.id).join(',');
 const local=String(user?.id||'');
 useEffect(()=>{
  if(!local||user?.isGuest||!ids){setPhotos({});return;}
  const controller=new AbortController();
  const requested=ids.split(',');
  setPhotos(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>requested.includes(id))));
  const fetchPhotos=async()=>{
   for(let offset=0;offset<requested.length;offset+=50){
    if(controller.signal.aborted)return;
    const batch=requested.slice(offset,offset+50);
    try{
     const response=await fetch('/api/meetings/avatars',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:batch}),signal:controller.signal});
     if(!response.ok)continue;
     const data=await response.json();
     if(controller.signal.aborted)return;
     const next=Object.fromEntries(batch.map(id=>[id,profileImage(data.avatars?.[id])]));
     setPhotos(previous=>({...previous,...next}));
    }catch{if(controller.signal.aborted)return;}
   }
  };
  void fetchPhotos();
  return()=>controller.abort();
 },[ids,local,user?.isGuest]);
 return participant=>participant.isLocal||String(participant.identity)===local?profileImage(user?.avatar):photos[String(participant.identity)]||'';
}
export default function ConferenceStage({roomId,onEnd,user,meetingView='gallery',onViewChange}){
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
 const avatarFor=useMeetingAvatars(participants,user);
 const [viewMenu,setViewMenu]=useState(false);
 useEffect(()=>{if(!viewMenu)return;const close=e=>{if(e.key==='Escape')setViewMenu(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[viewMenu]);
 const [drawer,setDrawer]=useState('');
 const [,setHandRevision]=useState(0);
 const [handPending,setHandPending]=useState(false);
 const [handError,setHandError]=useState('');
 const handBusy=useRef(false);
 useEffect(()=>{
  const update=()=>setHandRevision(v=>v+1);
  const events=[RoomEvent.ParticipantAttributesChanged,RoomEvent.ParticipantNameChanged,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.Reconnected];
  events.forEach(event=>room.on(event,update));
  return()=>events.forEach(event=>room.off(event,update));
 },[room]);
 // Attributes are presentation state only, never a permission or host role.
 const handRaised=p=>p?.attributes?.['nexus.handRaised']==='true';
 const localHand=handRaised(room.localParticipant);
 const raisedCount=participants.filter(handRaised).length;
 async function toggleHand(){
  if(handBusy.current)return;
  handBusy.current=true;setHandPending(true);setHandError('');
  try{await room.localParticipant.setAttributes({'nexus.handRaised':localHand?'':'true'});setHandRevision(v=>v+1);}
  catch{setHandError('Could not update your raised hand. Try again.');}
  finally{handBusy.current=false;setHandPending(false);}
 }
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
 const featured=meetingView==='speaker'?(activeSpeakers.find(p=>stage.filmstrip.some(t=>t.participant.identity===p.identity))?.identity||stage.filmstrip.find(t=>!t.participant.isLocal)?.participant.identity||stage.filmstrip[0]?.participant.identity):null;
 // Per-publication adaptive receive quality, including desktop receivers.
 // Preserve the subscribed track and SFU/ICE session; only select simulcast layers.
 useEffect(()=>{
  const mobile=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const states=new Map();let busy=false,disposed=false;
  const levels=[VideoQuality.LOW,VideoQuality.MEDIUM,VideoQuality.HIGH];
  const cap=()=>room.remoteParticipants.size<=3?2:1;
  const apply=(pub,state,tier)=>{
   if(disposed||!pub.isSubscribed)return;
   try{pub.setVideoQuality(levels[tier]);state.tier=tier;state.bad=0;state.good=0;state.prev=null;}catch{}
  };
  const update=()=>{
   const active=new Set();
   for(const p of room.remoteParticipants.values())for(const pub of p.trackPublications.values()){
    if(pub.source!==Track.Source.Camera||!pub.isSubscribed||typeof pub.setVideoQuality!=='function')continue;
    active.add(pub);
    const prior=states.get(pub);
    if(!prior||prior.track!==pub.track){
     const state={tier:Math.min(cap(),mobile?1:2),good:0,bad:0,prev:null,track:pub.track};
     states.set(pub,state);apply(pub,state,state.tier);
    }else if(prior.tier>cap())apply(pub,prior,cap());
   }
   for(const pub of states.keys())if(!active.has(pub))states.delete(pub);
  };
  async function sample(){
   if(busy||disposed)return;
   if(room.state!=='connected'||document.visibilityState!=='visible'){for(const s of states.values()){s.prev=null;s.good=0;s.bad=0;}return;}
   busy=true;
   try{
    update();
    for(const [pub,s] of states){
     const track=pub.track;
     if(!track||pub.isMuted){s.prev=null;s.good=0;s.bad=0;continue;}
     let report;try{report=await track.getRTCStatsReport?.();}catch{report=null;}
     if(disposed||states.get(pub)!==s||pub.track!==track)continue;
     const current=receiverCounters(report),interval=receiverInterval(s.prev,current);
     s.prev=current;
     const next=receiverQualityStep(s,interval,cap());
     if(next.tier!==s.tier)apply(pub,s,next.tier);
     else{s.bad=next.bad;s.good=next.good;}
    }
   }finally{busy=false;}
  }
  const events=[RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.Reconnected];
  events.forEach(e=>room.on(e,update));update();
  const timer=setInterval(()=>{sample().catch(()=>{});},3000);
  return()=>{disposed=true;clearInterval(timer);events.forEach(e=>room.off(e,update));};
 },[room]);
 const leave=async()=>{try{await room.disconnect()}finally{onEnd?.()}};
 return <div className="nexus-conference-stage" data-lk-theme="default">
   {stage.mode!=='screen'&&<header className="nexus-meeting-header"><div><span className="nexus-meeting-header-mark"><Video size={17}/></span><strong>Meeting {roomId}</strong></div><button type="button" onClick={()=>setDrawer(d=>d==='people'?'':'people')} aria-label="Show participants"><Users size={17}/><span>{participants.length}</span></button></header>}
   <div ref={stageRef} className={'nexus-video-area '+(drawer?'nexus-with-drawer':'')+(fullscreen?' nexus-fullscreen-share':'')}>
     {stage.mode==='screen'&&<button type="button" className="nexus-share-fullscreen-button" aria-label={fullscreen?'Exit shared screen fullscreen':'View shared screen fullscreen'} onClick={toggleFullscreen}>{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span>{fullscreen?'Exit fullscreen':'Fullscreen'}</span></button>}
     {fullscreenError&&<p role="alert" className="nexus-fullscreen-error">{fullscreenError}</p>}
     <div className="nexus-stage-layout" data-stage-mode={stage.mode} data-participants={stage.filmstrip.length}>
       {stage.mode==='screen'&&<div className="nexus-primary-stage" aria-label="Shared screen in main view">
         {stage.main?<ParticipantTile key={`${stage.main.participant?.identity||'participant'}:${stage.main.source}`} trackRef={stage.main}/>:<div className="nexus-stage-empty">Waiting for participants to connect…</div>}
         <div className="nexus-stage-mode-label">Screen sharing</div>
       </div>}
       {stage.filmstrip.length>0&&<div className={stage.mode==='grid'?'nexus-camera-grid':'nexus-stage-filmstrip'} data-layout={meetingView} aria-label="Participant cameras">
         {stage.filmstrip.map(track=><div className={stage.mode==='grid'?'nexus-camera-grid-tile':'nexus-stage-thumbnail'} key={`${track.participant?.identity||track.participant?.sid||'participant'}:${track.source}`} data-camera-placeholder={!track.publication} data-featured={featured===track.participant.identity}><ParticipantTile trackRef={track}/><div className="nexus-camera-portrait"><ProfileAvatar name={track.participant.name||track.participant.identity} src={avatarFor(track.participant)} className="nexus-camera-avatar"/></div>{handRaised(track.participant)&&<span className="nexus-raised-hand" role="status" aria-label="Hand raised"><Hand size={17}/><span>Hand raised</span></span>}</div>)}
       </div>}
     </div>
     <RoomAudioRenderer/>
   </div>
   {drawer&&<aside className="nexus-meeting-drawer">
     <div className="nexus-drawer-head"><h2>{drawer==='chat'?'Meeting Chat':'Participants'}</h2><button aria-label="Close meeting panel" onClick={()=>setDrawer('')}><X size={18}/></button></div>
     {drawer==='chat'?<div className="nexus-real-chat"><Chat/></div>:<div className="nexus-real-roster">{participants.map(p=><div key={p.sid||p.identity} className="nexus-roster-person"><ProfileAvatar name={p.name||p.identity} src={avatarFor(p)} className="nexus-roster-avatar"/><div><strong>{p.name||p.identity||'Member'}</strong><p>{p.isLocal?'You':'Connected'}{handRaised(p)?' · Hand raised':''}</p></div>{handRaised(p)&&<Hand className="nexus-roster-hand" size={17} aria-label="Hand raised"/>}</div>)}</div>}
   </aside>}
   <MeetingDiagnostics room={room} expanded={showDiagnostics} onClose={()=>setShowDiagnostics(false)}/>
   {raisedCount>0&&<button type="button" className="nexus-hand-summary" onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Hand size={16}/>{raisedCount} {raisedCount===1?'hand':'hands'} raised</button>}
   {handError&&<p className="nexus-hand-error" role="alert">{handError}</p>}
   <footer className="nexus-float-toolbar" role="toolbar" aria-label="Meeting controls">
     <div className="nexus-toolbar-cluster nexus-toolbar-media">
     <TrackToggle source={Track.Source.Microphone} showIcon={true} aria-label="Toggle microphone" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.Camera} showIcon={true} aria-label="Toggle camera" className="nexus-meeting-control"/>
     <TrackToggle source={Track.Source.ScreenShare} showIcon={true} aria-label="Share screen" className="nexus-meeting-control"/>
     <MobileAudioOutput hiddenControl/>
     </div><div className="nexus-toolbar-cluster nexus-toolbar-actions">
     <button type="button" aria-label="Change meeting view" title="Change meeting view" aria-expanded={viewMenu} className={'nexus-meeting-control '+(viewMenu?'nexus-active':'')} onClick={()=>setViewMenu(v=>!v)}><Grid2X2 size={19}/></button>
     {viewMenu&&<div className="nexus-view-menu" role="group" aria-label="Meeting layout">
      <strong>Meeting view</strong>
      {stage.mode==='screen'&&<p>Applies when screen sharing ends.</p>}
      {[['gallery','Gallery'],['speaker','Speaker']].map(([value,label])=><button key={value} type="button" aria-pressed={meetingView===value} onClick={()=>{onViewChange?.(value);setViewMenu(false)}}>{label}<span>{meetingView===value?'✓':''}</span></button>)}
     </div>}
     <button type="button" aria-label={localHand?'Lower hand':'Raise hand'} title={localHand?'Lower hand':'Raise hand'} aria-pressed={localHand} disabled={handPending} className={'nexus-meeting-control nexus-hand-control '+(localHand?'nexus-hand-active':'')} onClick={toggleHand}><Hand size={19}/></button>
     </div><div className="nexus-toolbar-cluster nexus-toolbar-people">
     <button aria-label="Meeting chat" aria-pressed={drawer==='chat'} className={'nexus-meeting-control '+(drawer==='chat'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='chat'?'':'chat')}><MessageCircle size={19}/></button>
     <button aria-label="Participants" aria-pressed={drawer==='people'} className={'nexus-meeting-control '+(drawer==='people'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Users size={19}/></button>
     <button aria-label="More meeting options" className="nexus-meeting-control" onClick={()=>window.dispatchEvent(new Event('novanexus:meeting-more'))}><MoreVertical size={19}/></button>
     </div><button aria-label="End meeting" title="End meeting" onClick={leave} className="nexus-end-call"><PhoneOff size={19}/><span>Leave</span></button>
   </footer>
 </div>;
}
