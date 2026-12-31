import {T,LanguageSelect,useLocale} from './LocaleProvider';
import {videoLatencyCounters,videoLatencyInterval,videoLatencyStep,videoLatencySampleDue,activeVideoLatencyTier} from './video-latency.mjs';
import React,{useEffect,useRef,useState} from 'react';
import RemoteVideoPlaybackRecovery from './RemoteVideoPlaybackRecovery';
import {ParticipantTile,RoomAudioRenderer,TrackToggle,useTracks,useParticipants,useRoomContext,useLocalParticipant,Chat} from '@livekit/components-react';
import {Track,RoomEvent,VideoQuality} from 'livekit-client';
import {Mic,Video,MonitorUp,MessageCircle,Users,MoreVertical,PhoneOff,Disc,X,Grid2X2,Maximize2,Minimize2,Hand} from 'lucide-react';
import NeuralVideoEnhancement from './NeuralVideoEnhancement';
import CameraControl from './CameraControl';
import MeetingDiagnostics from './MeetingDiagnostics';
import {selectStage,localSharePreviewAllowed} from './meeting-stage.mjs';
import {desiredReceiveTier} from './media-quality.mjs';
import MobileAudioOutput from './MobileAudioOutput';
import {profileImage,avatarInitials,workspaceParticipantIds} from './meeting-avatars.mjs';
import MeetingModeration, {UnmuteRequestNotice} from './MeetingModeration';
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
export default function ConferenceStage({onOpenMeetingOptions,roomId,onEnd,user,isHost=false,activeBreakoutId=0,meetingView='gallery',onViewChange,cameraPrefs,initialCameraEnabled,preferredQuality,videoPriority,enhanceVideo=false,aiEnhance=false,requestedRoute,transportPolicy,routeAttempt,nimeComparisonSession}){
 const {t:tr}=useLocale();
 const room=useRoomContext();
 const {isScreenShareEnabled}=useLocalParticipant();
 const [shareBusy,setShareBusy]=useState(false);
 const [shareNotice,setShareNotice]=useState('');
 async function toggleScreenShare(){
  if(shareBusy)return;
  setShareBusy(true);setShareNotice('');
  try{await room.localParticipant.setScreenShareEnabled(!isScreenShareEnabled,isScreenShareEnabled?undefined:{audio:true});
   if(!isScreenShareEnabled&&!room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio)?.track)setShareNotice('Screen shared without sound. To include sound, select a supported surface and enable audio in the browser sharing dialog.');
  }catch(e){if(e?.name!=='NotAllowedError')setShareNotice(e?.message||'Unable to share screen');}
  finally{setShareBusy(false);}
 }
 const stageRef=useRef(null);
 const [fullscreen,setFullscreen]=useState(false);
 const [focusShare,setFocusShare]=useState(false);
 const [mobileLayout,setMobileLayout]=useState(()=>window.matchMedia('(max-width:800px), (max-width:1100px) and (orientation:landscape) and (pointer:coarse)').matches);
 useEffect(()=>{const mq=window.matchMedia('(max-width:800px), (max-width:1100px) and (orientation:landscape) and (pointer:coarse)');const sync=()=>setMobileLayout(mq.matches);mq.addEventListener?.('change',sync);return()=>mq.removeEventListener?.('change',sync)},[]);
 useEffect(()=>{const orientation=window.matchMedia('(orientation: portrait)');const reset=()=>{setFocusShare(false);};orientation.addEventListener?.('change',reset);window.addEventListener('orientationchange',reset);return()=>{orientation.removeEventListener?.('change',reset);window.removeEventListener('orientationchange',reset);};},[]);
 const [fullscreenError,setFullscreenError]=useState('');
 useEffect(()=>{const update=()=>setFullscreen(document.fullscreenElement===stageRef.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update)},[]);
 async function toggleFullscreen(){
  setFullscreenError('');
  if(mobileLayout){setFocusShare(v=>!v);return;}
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
 // Mobile options dispatch the same actions used by desktop controls.
 useEffect(()=>{
  const action=e=>{
   if(e.detail==='chat'||e.detail==='people'){setDrawer(d=>d===e.detail?'':e.detail);return;}
   if(e.detail==='hand')void toggleHand();
  };
  window.addEventListener('novanexus:mobile-meeting-action',action);
  return()=>window.removeEventListener('novanexus:mobile-meeting-action',action);
 });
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
 const audioReliefRef=useRef(false);
 const featuredRef=useRef(featured),receiveUpdateRef=useRef(null);
 featuredRef.current=featured;
 // LiveKit remains authoritative for congestion control. A short, bounded
 // receiver ceiling trial addresses sustained measured playout buffering.
 useEffect(()=>{
  const requested=new Map(),history=new Map();
  let disposed=false,busy=false,pending=false;
  let audioRelief=audioReliefRef.current;
  const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const update=async()=>{
   if(disposed||room.state!=='connected'||document.visibilityState!=='visible')return;
   if(busy){pending=true;return;}
   busy=true;
   try{
    const active=new Set();
    for(const p of room.remoteParticipants.values())for(const pub of p.trackPublications.values()){
     if(pub.source!==Track.Source.Camera||!pub.isSubscribed||!pub.track||pub.isMuted||typeof pub.setVideoQuality!=='function')continue;
     const track=pub.track;
     let cap=desiredReceiveTier(room.remoteParticipants.size,featuredRef.current===p.identity);
     active.add(pub);
     let tier=cap;
     if(mobile){
      const observed=history.get(pub),previous=observed?.track===track?observed:null;
      if(videoLatencySampleDue(previous?.sampledAt,performance.now())){
       let counters=null;
       try{counters=videoLatencyCounters(await track.getRTCStatsReport?.());}catch{}
       if(disposed||room.state!=='connected'||pub.track!==track||pub.isMuted||!pub.isSubscribed)continue;
       cap=desiredReceiveTier(room.remoteParticipants.size,featuredRef.current===p.identity);
       const state=videoLatencyStep(previous?.state,videoLatencyInterval(previous?.counters,counters),Date.now(),cap);
       history.set(pub,{track,counters,state,sampledAt:performance.now()});tier=state.tier;
      }else{
       // Speaker/layout changes must not reset a real buffering observation
       // or manufacture extra samples from rapid UI events.
       tier=activeVideoLatencyTier(previous.state,Date.now(),cap);
      }
     }
     const quality=tier===2&&!audioRelief?VideoQuality.HIGH:VideoQuality.MEDIUM;
     if(requested.get(pub)?.track===track&&requested.get(pub)?.quality===quality)continue;
     try{pub.setVideoQuality(quality);requested.set(pub,{track,quality});}catch{}
    }
    for(const pub of requested.keys())if(!active.has(pub))requested.delete(pub);
    for(const pub of history.keys())if(!active.has(pub))history.delete(pub);
   }finally{busy=false;if(pending&&!disposed){pending=false;void update();}}
  };
  const relief=e=>{audioRelief=e.detail===true;audioReliefRef.current=audioRelief;void update();};
  window.addEventListener('novanexus:audio-relief',relief);
  const reconnect=()=>{requested.clear();history.clear();void update();};
  const events=[RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected];
  events.forEach(e=>room.on(e,update));room.on(RoomEvent.Reconnected,reconnect);void update();
  receiveUpdateRef.current=update;
  const timer=mobile?setInterval(update,5000):null;
  return()=>{disposed=true;if(receiveUpdateRef.current===update)receiveUpdateRef.current=null;if(timer)clearInterval(timer);window.removeEventListener('novanexus:audio-relief',relief);events.forEach(e=>room.off(e,update));room.off(RoomEvent.Reconnected,reconnect);};
 },[room]);
 useEffect(()=>{void receiveUpdateRef.current?.();},[featured]);
 const localShare=stage.mode==='screen'&&stage.main?.participant?.isLocal;
 const shareTrack=localShare?stage.main.publication?.track?.mediaStreamTrack:null;
 const surface=shareTrack?.getSettings?.().displaySurface;
 const [previewTrack,setPreviewTrack]=useState(null);
 const [snapshot,setSnapshot]=useState(null);
 const [snapshotBusy,setSnapshotBusy]=useState(false);
 const snapshotJob=useRef(null);
 useEffect(()=>{setSnapshot(null);setSnapshotBusy(false);return()=>{snapshotJob.current?.cancel();snapshotJob.current=null}},[shareTrack]);
 async function captureShareSnapshot(){
  if(!shareTrack||snapshotJob.current||shareTrack.readyState!=='live')return;
  setSnapshot(null);setSnapshotBusy(true);
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=new MediaStream([shareTrack]);
  let cancelled=false,timer=null;const job={cancel(){cancelled=true;if(timer)clearTimeout(timer);video.pause();video.srcObject=null;}};snapshotJob.current=job;
  try{await video.play();if(cancelled)return;
   timer=setTimeout(()=>{try{if(cancelled||shareTrack.readyState!=='live'||!video.videoWidth)return;const canvas=document.createElement('canvas');const scale=Math.min(1,1280/video.videoWidth);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);const ctx=canvas.getContext('2d');if(ctx){ctx.drawImage(video,0,0,canvas.width,canvas.height);setSnapshot({track:shareTrack,url:canvas.toDataURL('image/jpeg',.85)});}}catch{}finally{job.cancel();if(snapshotJob.current===job){snapshotJob.current=null;setSnapshotBusy(false);}}},3000);
  }catch{job.cancel();if(snapshotJob.current===job){snapshotJob.current=null;setSnapshotBusy(false);}}
 }

 const [shareCameraChoice,setShowShareCameras]=useState(null);
 const showShareCameras=shareCameraChoice??!mobileLayout;
 useEffect(()=>{setShowShareCameras(null);setFocusShare(false)},[stage.main?.publication]);
 const validSnapshot=localShare&&snapshot?.track===shareTrack?snapshot:null;
 const localPreview=localShare&&localSharePreviewAllowed(surface,previewTrack===shareTrack&&!!shareTrack);
 useEffect(()=>{setPreviewTrack(null)},[shareTrack]);
 const aiTarget=aiEnhance&&stage.mode==='grid'?(stage.filmstrip.find(t=>t.participant.identity===featured&&!t.participant.isLocal&&t.publication&&!t.publication.isMuted)||stage.filmstrip.find(t=>!t.participant.isLocal&&t.publication&&!t.publication.isMuted))?.participant.identity:null;
 const leave=async()=>{try{await room.disconnect()}finally{onEnd?.()}};
 return <div className="nexus-conference-stage" data-lk-theme="default" style={{'--nexus-room-background':/^#[0-9a-f]{6}$/i.test(cameraPrefs?.callRoomBackground||'')?cameraPrefs.callRoomBackground:'#090a0c'}} data-video-enhance={enhanceVideo} data-share-focus={mobileLayout&&focusShare&&stage.mode==='screen'}>
   {enhanceVideo&&<svg aria-hidden="true" width="0" height="0" style={{position:'absolute',pointerEvents:'none'}}><defs><filter id="nexus-camera-sharpen" colorInterpolationFilters="sRGB"><feConvolveMatrix order="3" kernelMatrix="0 -0.10 0 -0.10 1.40 -0.10 0 -0.10 0" edgeMode="duplicate" preserveAlpha="true"/></filter></defs></svg>}
   {stage.mode!=='screen'&&<header className="nexus-meeting-header"><div><span className="nexus-meeting-header-mark"><Video size={17}/></span><strong>{tr('Meeting')} {roomId}</strong></div><button type="button" onClick={()=>setDrawer(d=>d==='people'?'':'people')} aria-label={tr("Show participants")}><Users size={17}/><span>{participants.length}</span></button></header>}
   <div ref={stageRef} className={'nexus-video-area '+(drawer?'nexus-with-drawer':'')+(fullscreen?' nexus-fullscreen-share':'')}>
     {stage.mode==='screen'&&!stage.main?.participant?.isLocal&&<button type="button" className="nexus-share-fullscreen-button" aria-label={mobileLayout?(focusShare?'Exit focus view':'Expand shared content'):(fullscreen?'Exit shared screen fullscreen':'View shared screen fullscreen')} onClick={toggleFullscreen}>{fullscreen||focusShare?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span>{tr(mobileLayout?(focusShare?'Exit focus':'Expand'):(fullscreen?'Exit fullscreen':'Fullscreen'))}</span></button>}
     {fullscreenError&&<p role="alert" className="nexus-fullscreen-error">{fullscreenError}</p>}
     <div className="nexus-stage-layout" data-stage-mode={stage.mode} data-share-cameras={showShareCameras} data-participants={stage.filmstrip.length}>
       {stage.mode==='screen'&&<div className="nexus-primary-stage" aria-label="Shared screen in main view">
         {localShare&&!localPreview?<div className="nexus-local-share-status" role="status">{validSnapshot?<img className="nexus-share-snapshot" src={validSnapshot.url} alt="Last captured shared-content preview"/>:<span className="nexus-local-share-icon"><MonitorUp size={36}/></span>}<h2>You are sharing your screen</h2><p>Your shared content is being sent to meeting participants.</p><p className="nexus-local-share-hint">Switch to the application or tab you want to present. Use the existing screen sharing control to stop sharing.</p>{!mobileLayout&&<div className="nexus-share-snapshot-actions"><button type="button" className="nexus-share-preview-toggle" disabled={snapshotBusy} onClick={captureShareSnapshot}>{snapshotBusy?'Capturing in 3 seconds — switch to shared content':validSnapshot?'Refresh preview snapshot':'Capture preview snapshot'}</button>{validSnapshot&&<button type="button" className="nexus-share-preview-toggle" onClick={()=>setSnapshot(null)}>Clear snapshot</button>}</div>}{validSnapshot&&<p className="nexus-local-share-hint">Still image — not a live preview. Refresh to capture current content.</p>}{localSharePreviewAllowed(surface,true)&&<button type="button" className="nexus-share-preview-toggle" onClick={()=>{if(window.confirm('Only preview a different window or tab. Is the shared surface separate from this meeting?'))setPreviewTrack(shareTrack)}}>Show shared-content preview</button>}</div>:stage.main?<ParticipantTile key={`${stage.main.participant?.identity||'participant'}:${stage.main.source}`} trackRef={stage.main}/>:<div className="nexus-stage-empty">{tr("Waiting for participants to connect…")}</div>}
         <div className="nexus-stage-mode-label">Screen sharing</div>
         <div className="nexus-share-view-controls">{localPreview&&<button type="button" onClick={()=>setPreviewTrack(null)}>{tr("Hide preview")}</button>}<button type="button" aria-pressed={showShareCameras} onClick={()=>setShowShareCameras(!showShareCameras)}>{tr(showShareCameras?'Hide cameras':'Show cameras')}</button></div>
       </div>}
       {stage.filmstrip.length>0&&<div className={stage.mode==='grid'?'nexus-camera-grid':'nexus-stage-filmstrip'} data-layout={meetingView} aria-label="Participant cameras">
         {stage.filmstrip.filter(track=>stage.mode!=='screen'||!mobileLayout||!track.participant.isLocal).map(track=><div className={stage.mode==='grid'?'nexus-camera-grid-tile':'nexus-stage-thumbnail'} key={`${track.participant?.identity||track.participant?.sid||'participant'}:${track.source}`} data-remote-camera={!track.participant.isLocal} data-camera-placeholder={!track.publication} data-featured={featured===track.participant.identity}><ParticipantTile trackRef={track}/>{aiTarget===track.participant.identity&&<NeuralVideoEnhancement enabled={true} muted={!track.publication||track.publication.isMuted}/>}<div className="nexus-camera-portrait"><ProfileAvatar name={track.participant.name||track.participant.identity} src={avatarFor(track.participant)} className="nexus-camera-avatar"/></div>{handRaised(track.participant)&&<span className="nexus-raised-hand" role="status" aria-label={tr("Hand raised")}><Hand size={17}/><span>{tr("Hand raised")}</span></span>}</div>)}
       </div>}
     </div>
     <RoomAudioRenderer/>
     <RemoteVideoPlaybackRecovery stageRef={stageRef}/>
   </div>
   {drawer&&<aside className="nexus-meeting-drawer">
     <div className="nexus-drawer-head"><h2>{tr(drawer==='chat'?'Meeting chat':'Participants')}</h2><button aria-label={tr("Close meeting panel")} onClick={()=>setDrawer('')}><X size={18}/></button></div>
     {drawer==='chat'?<div className="nexus-real-chat"><Chat/></div>:<div className="nexus-real-roster">{participants.map(p=><div key={p.sid||p.identity} className="nexus-roster-person"><ProfileAvatar name={p.name||p.identity} src={avatarFor(p)} className="nexus-roster-avatar"/><div><strong>{p.name||p.identity||'Member'}</strong><p>{tr(p.isLocal?'You':'Connected')}{handRaised(p)?' · '+tr('Hand raised'):''}</p></div>{handRaised(p)&&<Hand className="nexus-roster-hand" size={17} aria-label={tr("Hand raised")}/>} {isHost&&!p.isLocal&&<MeetingModeration key={p.sid||p.identity} participant={p} roomId={roomId} breakoutId={activeBreakoutId} raised={handRaised(p)}/>}</div>)}</div>}
   </aside>}
   <MeetingDiagnostics nimeComparisonSession={nimeComparisonSession} requestedRoute={requestedRoute} transportPolicy={transportPolicy} routeAttempt={routeAttempt} room={room} preferredQuality={preferredQuality} preferredFps={cameraPrefs?.callFrameRate} videoPriority={videoPriority} expanded={showDiagnostics} onClose={()=>setShowDiagnostics(false)}/>
   {raisedCount>0&&<button type="button" className="nexus-hand-summary" onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Hand size={16}/>{raisedCount} {raisedCount===1?'hand':'hands'} raised</button>}
   {shareNotice&&<div className="nexus-media-warning" style={{pointerEvents:"auto"}} role="status">{shareNotice} <button type="button" onClick={()=>setShareNotice("")} aria-label={tr("Dismiss sharing notice")}>×</button></div>}
   <UnmuteRequestNotice room={room}/>
   {handError&&<p className="nexus-hand-error" role="alert">{handError}</p>}
   <footer className="nexus-float-toolbar" role="toolbar" aria-label={tr("Meeting controls")}>
     <div className="nexus-toolbar-cluster nexus-toolbar-media">
     <TrackToggle source={Track.Source.Microphone} showIcon={true} aria-label={tr("Toggle microphone")} className="nexus-meeting-control nexus-dock-mic"/>
     <CameraControl prefs={cameraPrefs} initialEnabled={initialCameraEnabled}/>
     <button type="button" disabled={shareBusy} aria-pressed={isScreenShareEnabled} aria-label={tr(isScreenShareEnabled?"Stop sharing screen":"Share screen and optional audio")} title={tr(isScreenShareEnabled?"Stop sharing":"Share screen — choose audio in browser dialog")} className={"nexus-meeting-control nexus-dock-secondary "+(isScreenShareEnabled?"nexus-active":"")} onClick={toggleScreenShare}><MonitorUp size={19}/></button>
     <MobileAudioOutput/>
     </div><div className="nexus-toolbar-cluster nexus-toolbar-actions">
     <button type="button" aria-label={tr("Change meeting view")} title={tr("Change meeting view")} aria-expanded={viewMenu} className={'nexus-meeting-control '+(viewMenu?'nexus-active':'')} onClick={()=>setViewMenu(v=>!v)}><Grid2X2 size={19}/></button>
     {viewMenu&&<div className="nexus-view-menu" role="group" aria-label={tr("Meeting layout")}>
      <strong>Meeting view</strong>
      {stage.mode==='screen'&&<p>Applies when screen sharing ends.</p>}
      {[['gallery','Gallery'],['speaker','Speaker']].map(([value,label])=><button key={value} type="button" aria-pressed={meetingView===value} onClick={()=>{onViewChange?.(value);setViewMenu(false)}}>{tr(label)}<span>{meetingView===value?'✓':''}</span></button>)}
     </div>}
     <button type="button" aria-label={tr(localHand?'Lower hand':'Raise hand')} title={tr(localHand?'Lower hand':'Raise hand')} aria-pressed={localHand} disabled={handPending} className={'nexus-meeting-control nexus-hand-control '+(localHand?'nexus-hand-active':'')} onClick={toggleHand}><Hand size={19}/></button>
     </div><div className="nexus-toolbar-cluster nexus-toolbar-people">
     <button aria-label={tr("Meeting chat")} aria-pressed={drawer==='chat'} className={'nexus-meeting-control nexus-dock-secondary '+(drawer==='chat'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='chat'?'':'chat')}><MessageCircle size={19}/></button>
     <button aria-label={tr("Participants")} aria-pressed={drawer==='people'} className={'nexus-meeting-control nexus-dock-secondary '+(drawer==='people'?'nexus-active':'')} onClick={()=>setDrawer(d=>d==='people'?'':'people')}><Users size={19}/></button>
     <button aria-label={tr("More meeting options")} className="nexus-meeting-control nexus-dock-more" onClick={onOpenMeetingOptions}><MoreVertical size={19}/></button>
     </div><button aria-label={tr("End meeting")} title={tr("End meeting")} onClick={leave} className="nexus-end-call"><PhoneOff size={19}/><span><T>Leave</T></span></button>
   </footer>
 </div>;
}

