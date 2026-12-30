import React, {useEffect,useMemo,useRef,useState} from 'react';
import {LiveKitRoom, useRoomContext} from '@livekit/components-react';
import {RoomEvent,Track} from 'livekit-client';
import ConferenceStage from './ConferenceStage';
import MeetingPrejoin from './MeetingPrejoin';
import {WaitingRoom,HostWaitingRoom} from './MeetingWaitingRoom';
import MobileCameraRecovery from './MobileCameraRecovery';
import MobileBandwidthController from './MobileBandwidthController';
import AudioCongestionGuard from './AudioCongestionGuard';
import NimeRouteController from './NimeRouteController';
import {chooseNimePolicy,readNimeHint} from './nime-route.mjs';
import {liveKitSignalingOrigin} from './meeting-origin.mjs';
import {mayStartJoin,acceptJoinResponse,recoveryDelayMs,meetingTransportPolicy,startupPeerConnectionMode,mayConfirmStableConnection} from './meeting-reconnect.mjs';
import VideoSettings from './VideoSettings';
import MeetingPermissionPrompt from './MeetingPermissionPrompt';
import MeetingExtras from './MeetingExtras';
import {readChatPreferences} from './ChatPreferences';
import {mobileCameraDevice} from './media-quality.mjs';
import {useSharedPeerConnection} from './mobile-bandwidth.mjs';
import {cameraOptions,preferHardwareH264} from './camera-options.mjs';
import '@livekit/components-styles';

// The built-in conference controls provide microphone, camera, screen sharing,
// active-speaker layouts, in-room chat and a real leave button.
export default function MeetingRoom({roomId,user,onEnd,autoJoin=false,hostStart=false,audioOnly=false,initialConnection=null,resume=false,onJoined}) {
  const [permissionReady,setPermissionReady]=useState(hostStart||resume);
  const [maxParticipants,setMaxParticipants] = useState(1000);
  const preferenceId=initialConnection?.guest?0:(user?.id||0);
  const [prefs,setPrefs] = useState(()=>{const saved=readChatPreferences(preferenceId);return resume||initialConnection?.guest&&autoJoin?{...saved,callCamEnabled:false,callMicEnabled:false}:saved;});
  // iPadOS can advertise a desktop user agent; detect touch-capable Apple tablets too.
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const preferMobileH264=preferHardwareH264();
  const camera=useMemo(()=>cameraOptions(prefs,preferMobileH264),[prefs.callQuality,prefs.callVideoDevice,prefs.callVideoPriority,prefs.callSingleStream,prefs.callFrameRate,preferMobileH264]);

  const routeTrialUsed=useRef(false);
  // Keep anonymous comparison samples across a LiveKit token remount, not across meetings.
  const nimeComparisonSession=useMemo(()=>({rows:[],sequence:0}),[roomId,preferenceId]);
  const learnedRelay=useRef(readNimeHint()&&navigator.connection?.type==='cellular');
  const routePolicy=(attempt)=>chooseNimePolicy({preference:prefs.callMediaRoute,attempt,learned:learnedRelay.current,network:navigator.connection?.type});
  const [showSettings,setShowSettings] = useState(false);
  const [showMeetingOptions,setShowMeetingOptions]=useState(false);
  const [meetingView,setMeetingView] = useState('gallery');
  const [activeBreakoutId,setActiveBreakoutId] = useState(0);
  const switchingRef=useRef(false);
  const autostartedRef=useRef(false);
  const retryTimerRef=useRef(null);
  const stableTimerRef=useRef(null);
  const retryAttemptsRef=useRef(0);
  const activeRoomRef=useRef(true);
  const connectedRef=useRef(false);
  const hasStableConnectionRef=useRef(false);
  const localMediaRef=useRef(null);
  const recoveryPendingRef=useRef(false);
  const joinInFlightRef=useRef(false);
  const requestEpochRef=useRef(0);
  const activeTokenRef=useRef(initialConnection?.guest?null:(initialConnection?.token||null));
  const waitingKeyRef=useRef('');
  const guestPasswordRef=useRef(initialConnection?.password||'');
  const [guestPassword,setGuestPassword]=useState(initialConnection?.password||'');
  const [guestPasswordRequired,setGuestPasswordRequired]=useState(initialConnection?.passwordRequired===true);
  const [guestDisplayName,setGuestDisplayName]=useState(user?.name||'Guest');
  const guestJoinNameRef=useRef(user?.name||'Guest');
  const [waiting,setWaiting]=useState(null);
  const recoveringRef=useRef(false);
  const [reconnecting,setReconnecting]=useState(false);
  useEffect(()=>{activeRoomRef.current=true;return ()=>{activeRoomRef.current=false;requestEpochRef.current++;if(retryTimerRef.current)clearTimeout(retryTimerRef.current);if(stableTimerRef.current)clearTimeout(stableTimerRef.current)}},[]);
  const [workspaceLimit,setWorkspaceLimit] = useState(1000);
  const [meetingBaseURL,setMeetingBaseURL]=useState(window.location.origin);
  useEffect(()=>{let active=true;fetch('/api/workspace/settings',{credentials:'same-origin'}).then(r=>r.json()).then(data=>{const max=Number(data?.settings?.default_meeting_limit);if(active&&Number.isInteger(max)&&max>=1&&max<=1000){setMaxParticipants(max);setWorkspaceLimit(max);}const requested=String(data?.settings?.meeting_public_url||'');if(active&&requested.startsWith('https://'))setMeetingBaseURL(requested.replace(/\/$/ ,''));}).catch(()=>{});return ()=>{active=false;};},[]);
  const [connection,setConnection] = useState(()=>initialConnection?.guest?null:initialConnection?{...initialConnection,requestedRoute:prefs.callMediaRoute||'auto',transportPolicy:routePolicy(0)}:null);
  // Freeze the room's creation settings for the lifetime of this token. The
  // active camera toolbar receives current options independently of the room.
  const initialMedia=useMemo(()=>({options:{singlePeerConnection:useSharedPeerConnection(connection?.peerConnectionMode||prefs.callPeerConnectionMode,mobileCameraDevice()),dynacast:camera.dynacast,videoCaptureDefaults:camera.capture,publishDefaults:camera.publish},audio:prefs.callMicEnabled===false?false:{echoCancellation:prefs.callEchoCancellation!==false,noiseSuppression:prefs.callNoiseSuppression!==false,...(prefs.callAudioDevice?{deviceId:prefs.callAudioDevice}:{})},video:audioOnly||prefs.callCamEnabled===false?false:camera.capture}),[connection?.token,permissionReady]);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const [ended,setEnded] = useState(false);
  const [copyFeedback,setCopyFeedback] = useState('');
  const [meetingPassword,setMeetingPassword] = useState('');
  const shareUrl=meetingBaseURL+'/'+encodeURIComponent(roomId||'');
  async function copyInvite(){try{await navigator.clipboard.writeText(shareUrl);setCopyFeedback('Invite link copied.');}catch{setCopyFeedback('Select and copy the invite link below.');}}

  async function join(breakoutID=0,useServerCapacity=false,recoveryAttempt=0,polling=false) {
    // Never issue overlapping room tokens: duplicate identities can displace
    // the active LiveKit publisher and trigger another ICE restart.
    if(!mayStartJoin({active:activeRoomRef.current,inFlight:joinInFlightRef.current}))return false;
    // Guests complete prejoin before requesting a token; a protected room
    // returns only a waiting credential until the host admits them.
    const guest=!!initialConnection?.guest;
    if(!/^[0-9]{8}$/.test(roomId||'')) {
      setError('Meeting ID must be exactly 8 digits.');
      return;
    }
    if(!guest&&!useServerCapacity&&(!Number.isInteger(maxParticipants)||maxParticipants<1||maxParticipants>workspaceLimit)){
      setError("Meeting capacity must be between 1 and the administrator's configured limit.");
      return;
    }
    joinInFlightRef.current=true;
    const epoch=++requestEpochRef.current;
    if(!polling){setLoading(true);setError('');}
    try {
      const response=await fetch(guest?'/api/meetings/guest-token':'/api/meetings/token',{
        method:'POST',
        credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(guest?{room:roomId,name:guestJoinNameRef.current,password:guestPasswordRef.current,waitingKey:waitingKeyRef.current}:{room:roomId,password:meetingPassword,waitingKey:waitingKeyRef.current,maxParticipants:useServerCapacity?0:maxParticipants,breakoutID})
      });
      const data=await response.json();
      if(!acceptJoinResponse({active:activeRoomRef.current,requestEpoch:epoch,currentEpoch:requestEpochRef.current})){
        if(data.waitingKey)void cancelWaiting(data.waitingKey);
        return false;
      }
      if(response.status===202&&data.waiting&&data.waitingKey){
        waitingKeyRef.current=data.waitingKey;guestPasswordRef.current='';setGuestPassword('');setError('');
        setWaiting(previous=>previous?.status==='pending'?previous:{status:'pending',breakoutID,useServerCapacity,recoveryAttempt});
        return true;
      }
      if(!response.ok){
        if(guest&&data.passwordRequired){setGuestPasswordRequired(true);guestPasswordRef.current='';setGuestPassword('');}
        if(guest&&response.status===410&&!polling){waitingKeyRef.current='';setGuestPasswordRequired(true);}
        if(polling&&response.status>=400&&response.status<500){setWaiting({status:'rejected'});waitingKeyRef.current='';}
        throw new Error(data.error||'Unable to join meeting');
      }
      if(!data.token)throw new Error('No meeting connection was issued');
      if(guest){guestPasswordRef.current='';setGuestPassword('');}
      setWaiting(null);setError('');
      setActiveBreakoutId(breakoutID);
      // Use the hostname visible to the participant's browser. The
      // Cloudflare Tunnel overrides upstream Host to the appliance IP,
      // which must not be returned as a WebSocket destination to public
      // participants. Caddy proxies /rtc at this browser origin.
      activeTokenRef.current=data.token;
      const peerConnectionMode=startupPeerConnectionMode({mode:prefs.callPeerConnectionMode||'auto',route:prefs.callMediaRoute||'auto',userAgent:navigator.userAgent,attempt:recoveryAttempt,hasStableConnection:hasStableConnectionRef.current||routeTrialUsed.current});
      setConnection({...data,serverUrl:liveKitSignalingOrigin(window.location),requestedRoute:prefs.callMediaRoute||'auto',transportPolicy:routePolicy(recoveryAttempt),routeAttempt:recoveryAttempt,peerConnectionMode});
      return true;
    }catch(err){if(activeRoomRef.current&&epoch===requestEpochRef.current)setError(err.message||'Video connection unavailable');return false;}
    finally{joinInFlightRef.current=false;if(activeRoomRef.current)setLoading(false);}
  }
  async function cancelWaiting(key=waitingKeyRef.current){
    if(!key)return;
    try{await fetch('/api/meetings/waiting/cancel',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:roomId,waitingKey:key}),keepalive:true});}catch{}
  }
  useEffect(()=>{
    if(waiting?.status!=='pending')return;
    let active=true,timer;
    const poll=async()=>{
      await join(waiting.breakoutID,waiting.useServerCapacity,waiting.recoveryAttempt,true);
      if(active)timer=setTimeout(poll,3000);
    };
    timer=setTimeout(poll,1500);
    return()=>{active=false;clearTimeout(timer)};
  },[waiting,roomId]);
  const leave=()=>{
    void cancelWaiting();waitingKeyRef.current='';
    activeRoomRef.current=false;
    requestEpochRef.current++;
    activeTokenRef.current=null;
    if(retryTimerRef.current){clearTimeout(retryTimerRef.current);retryTimerRef.current=null;}
    if(stableTimerRef.current){clearTimeout(stableTimerRef.current);stableTimerRef.current=null;}
    recoveryPendingRef.current=false;
    setEnded(true);onEnd();
  };
  function recoverConnection(message,forceTrial=false){
    if(!activeRoomRef.current||switchingRef.current)return;
    if(recoveryPendingRef.current || recoveringRef.current || retryTimerRef.current)return;
    recoveryPendingRef.current=true;
    if(stableTimerRef.current){clearTimeout(stableTimerRef.current);stableTimerRef.current=null;}
    if(connectedRef.current&&localMediaRef.current){const media=localMediaRef.current;setPrefs(previous=>({...previous,callCamEnabled:media.camera,callMicEnabled:media.microphone}));}
    connectedRef.current=false;
    // Reject delayed callbacks from the retiring room before unmounting it.
    activeTokenRef.current=null;
    setConnection(null);
    const recoveryMessage=prefs.callMediaRoute==='relay-only'?'TURN-only connection failed. No direct fallback is permitted. Verify relay reachability or choose Automatic in settings. '+message:message;
    setError(recoveryMessage);
    if(retryAttemptsRef.current>=2){recoveryPendingRef.current=false;setReconnecting(false);setError(recoveryMessage+' Automatic retries are exhausted. Check connection settings, then select Join meeting to retry.');return;}
    retryAttemptsRef.current+=1;
    const attempt=forceTrial?1:retryAttemptsRef.current;
    if(startupPeerConnectionMode({mode:prefs.callPeerConnectionMode||'auto',route:prefs.callMediaRoute||'auto',userAgent:navigator.userAgent,attempt,hasStableConnection:hasStableConnectionRef.current||routeTrialUsed.current})==='separate'&&prefs.callPeerConnectionMode!=='separate')setError(recoveryMessage+' Trying Android compatibility mode (separate media connections).');
    setReconnecting(true);
    retryTimerRef.current=window.setTimeout(async()=>{
      retryTimerRef.current=null;
      if(!activeRoomRef.current)return;
      recoveringRef.current=true;
      // Allow the old RTCPeerConnection to close before reusing this identity.
      // A second token request while another join is in progress is skipped.
      try{
        const ok=await join(activeBreakoutId,true,attempt);
        if(!ok&&activeRoomRef.current)setError('Reconnection was not established. Use Join Meeting to retry.');
      }finally{
        recoveringRef.current=false;
        recoveryPendingRef.current=false;
        if(activeRoomRef.current)setReconnecting(false);
      }
    },recoveryDelayMs(attempt));
  }
  async function switchBreakout(id){
    if(id===activeBreakoutId)return;
    // Explicit breakout transitions are not fresh Android startup trials.
    hasStableConnectionRef.current=true;
    switchingRef.current=true;
    if(retryTimerRef.current){clearTimeout(retryTimerRef.current);retryTimerRef.current=null;}
    recoveryPendingRef.current=false;
    try{await join(id,true);}finally{switchingRef.current=false;}
  }
  useEffect(()=>{if(!permissionReady||!autoJoin||autostartedRef.current||!/^[0-9]{8}$/.test(roomId))return;const timer=setTimeout(()=>{if(!activeRoomRef.current)return;autostartedRef.current=true;void join(0,true)},0);return()=>clearTimeout(timer);},[autoJoin,roomId,permissionReady]);

  if(!permissionReady&&!ended)return <MeetingPermissionPrompt audioOnly={audioOnly} onContinue={granted=>{if(granted===false)setPrefs(p=>({...p,callCamEnabled:false,callMicEnabled:false}));setPermissionReady(true);}} onCancel={leave}/>;
  if(connection&&!ended)return <div className="nexus-meeting-shell bg-zinc-950 text-white relative" data-lk-theme="default">
    <LiveKitRoom
      // A fresh token must create a fresh Room instance after an ICE failure.
      // The breakout ID alone stays unchanged during recovery and would reuse
      // the disconnected LiveKit instance rather than reconnecting.
      key={`${activeBreakoutId}:${connection.token}`}
      serverUrl={connection.serverUrl}
      token={connection.token}
      connect={true}
      options={initialMedia.options}
      connectOptions={{rtcConfig:{iceTransportPolicy:connection.transportPolicy||'all'}}}
      audio={initialMedia.audio}
      video={false}
      onConnected={()=>{
        if(activeTokenRef.current!==connection.token)return;
        connectedRef.current=true;
        onJoined?.();
        recoveryPendingRef.current=false;
        // A short-lived ICE connection is not proof of stability. Do not
        // reset the retry budget until the call stays up for 30 seconds.
        if(stableTimerRef.current)clearTimeout(stableTimerRef.current);
        stableTimerRef.current=window.setTimeout(()=>{
          if(mayConfirmStableConnection({active:activeRoomRef.current,connected:connectedRef.current,activeToken:activeTokenRef.current,token:connection.token})){
            hasStableConnectionRef.current=true;
            retryAttemptsRef.current=0;
          }
          stableTimerRef.current=null;
        },30000);
        if(retryTimerRef.current){clearTimeout(retryTimerRef.current);retryTimerRef.current=null;}
        recoveringRef.current=false;
        setReconnecting(false);
        setError('');
      }}
      onDisconnected={reason=>{if(activeTokenRef.current===connection.token)recoverConnection('Media session disconnected'+(reason==null?'':' (LiveKit reason '+String(reason)+')')+'. Check Call health for remote track status.')}}
      onError={e=>{
        if(activeTokenRef.current!==connection.token)return;
        const raw=String(e?.message||'Connection failed').slice(0,300);
        // LiveKit can report a transient media/device failure while its own
        // ICE reconnection logic is still running. Do not unmount the room
        // and interrupt a working camera/subscription in that case.
        if(connectedRef.current){
          setError('Media warning: '+raw+'. Reconnection is handled by LiveKit while the call remains open.');
          return;
        }
        const iceFailed=/pc connection|peer connection|ice|candidate|connectivity|transport/i.test(raw);
        recoverConnection(iceFailed
          ? 'Media connection could not be established. Retrying with a new token; inspect Call health and ICE routes. '+raw
          : 'Could not start the call. Trying again: '+raw);
      }}
      style={{height:'100%'}}>
      <RememberLocalMedia stateRef={localMediaRef}/>
      <MeetingOutputPreference deviceId={prefs.callSpeakerDevice}/>
      {connection.waitingRoom&&<HostWaitingRoom roomId={roomId}/>}
      <ConferenceStage onOpenMeetingOptions={()=>setShowMeetingOptions(true)} isHost={connection.isHost===true} activeBreakoutId={activeBreakoutId} nimeComparisonSession={nimeComparisonSession} requestedRoute={connection.requestedRoute} transportPolicy={connection.transportPolicy} routeAttempt={connection.routeAttempt||0} cameraPrefs={prefs} initialCameraEnabled={!!initialMedia.video} preferredQuality={prefs.callQuality} videoPriority={prefs.callVideoPriority} enhanceVideo={prefs.callVideoEnhance===true} aiEnhance={prefs.callAiEnhance===true} roomId={roomId} onEnd={leave} user={user} meetingView={meetingView} onViewChange={setMeetingView}/>
      {appleMobile&&!audioOnly&&<MobileCameraRecovery/>}
      {!audioOnly&&<MobileBandwidthController prefs={prefs}/>}
      {!audioOnly&&<AudioCongestionGuard/>}
      {!audioOnly&&<NimeRouteController allowTrial={!routeTrialUsed.current&&!initialConnection?.guest&&(!connection.waitingRoom||connection.isHost)} prefs={prefs} transportPolicy={connection.transportPolicy} onTrial={()=>{if(routeTrialUsed.current||!connectedRef.current)return;routeTrialUsed.current=true;learnedRelay.current=false;retryAttemptsRef.current=0;recoverConnection('NIME is testing an alternate relay route. Normal ICE will be restored if relay fails.',true);}}/>}
      <MeetingExtras expanded={showMeetingOptions} onClose={()=>setShowMeetingOptions(false)} guestDisplayName={guestDisplayName} onGuestNameChange={setGuestDisplayName} shareUrl={shareUrl} roomId={roomId} maxParticipants={connection.maxParticipants} user={user} isHost={connection.isHost} hostSecurity={connection.waitingRoom===true} onOpenSettings={()=>setShowSettings(true)} onSwitchBreakout={switchBreakout} activeBreakoutId={activeBreakoutId} meetingView={meetingView} onViewChange={setMeetingView}/>
      {showSettings&&<ConnectedSettings userId={preferenceId} settings={prefs} onSave={setPrefs} onClose={()=>setShowSettings(false)}/>}
    </LiveKitRoom>
    {error&&<div role="alert" className="fixed bottom-6 left-6 z-50 bg-red-800 text-white p-3 rounded-lg">{error}</div>}
  </div>;
  if(waiting)return <WaitingRoom roomId={roomId} user={user} rejected={waiting.status==='rejected'} error={error} onLeave={leave}/>;
  // A host-created meeting bypasses the lobby entirely. Other automatic
  // joins show only connecting status; on an invitation error they can still
  // use the regular prejoin to correct credentials or device preferences.
  if(hostStart||(autoJoin&&!error))return <main className="nexus-waiting-page">
    <section className="nexus-waiting-card">
      <div className="nexus-waiting-label">NovaNexus Meetings</div>
      <h1>{error&&!loading&&!reconnecting?'Unable to start meeting':hostStart?'Starting your meeting…':'Joining meeting…'}</h1>
      <div className="nexus-waiting-number">Meeting {roomId}</div>
      {error&&<p role="alert">{error}</p>}
      {(!error||loading||reconnecting)&&<div className="nexus-waiting-dots" role="status" aria-label="Connecting"><i/><i/><i/></div>}
      {error&&!loading&&!reconnecting&&<button type="button" onClick={()=>{retryAttemptsRef.current=0;hasStableConnectionRef.current=false;void join(0,true)}}>Retry connection</button>}
      {error&&!loading&&!reconnecting&&<button type="button" onClick={()=>setShowSettings(true)}>Connection settings</button>}
      <button type="button" onClick={leave}>Cancel</button>
      {showSettings&&<VideoSettings userId={preferenceId} settings={prefs} onSave={setPrefs} onClose={()=>setShowSettings(false)}/>}
    </section>
  </main>;
  return <>
    <MeetingPrejoin user={user} roomId={roomId} prefs={audioOnly?{...prefs,callCamEnabled:false,callMicEnabled:true}:prefs} onPrefsChange={setPrefs} loading={loading} reconnecting={reconnecting} audioOnly={audioOnly} previewAllowed={!showSettings&&(!autoJoin||!!error)} onJoin={()=>{retryAttemptsRef.current=0;hasStableConnectionRef.current=false;return join()}} onBack={leave} onSettings={()=>setShowSettings(true)} shareUrl={shareUrl} onCopy={copyInvite} copyFeedback={copyFeedback} error={error} passwordField={user?.isGuest?(guestPasswordRequired&&<label className="grid gap-2 text-sm">Meeting password
        <input type="password" autoComplete="off" maxLength={128} value={guestPassword} onChange={e=>{guestPasswordRef.current=e.target.value;setGuestPassword(e.target.value)}} className="rounded-lg border border-slate-300 bg-white p-3 text-slate-900"/>
      </label>):<label className="grid gap-2 text-sm">Meeting password (if required)
        <input type="password" autoComplete="off" value={meetingPassword} onChange={e=>setMeetingPassword(e.target.value)} className="rounded-lg border border-slate-300 bg-white p-3 text-slate-900"/>
      </label>}>
      <label className="grid gap-2 font-medium" htmlFor="meeting-limit">
        Maximum participants (1–{workspaceLimit})
        <input id="meeting-limit" className="w-full rounded-lg border border-slate-300 bg-white p-3 font-semibold text-slate-900"
          type="number" min={1} max={workspaceLimit} step={1} value={maxParticipants}
          onChange={e=>setMaxParticipants(Number(e.target.value))} />
      </label>
      <p className="text-xs text-slate-500">
        Capacity is configurable up to 1000; actual simultaneous audio/video capacity
        depends on server resources, bandwidth and browser conditions.
      </p>
    </MeetingPrejoin>
    {showSettings&&<VideoSettings userId={preferenceId} settings={prefs} onSave={setPrefs} onClose={()=>setShowSettings(false)}/>}
  </>;
}

function ConnectedSettings(props){
 const room=useRoomContext();
 return <VideoSettings {...props} room={room}/>;
}


function MeetingOutputPreference({deviceId}){
 const room=useRoomContext();
 const [notice,setNotice]=useState('');
 useEffect(()=>{
  if(!deviceId){setNotice('');return;}
  let live=true;
  const apply=async()=>{try{const ok=await room.switchActiveDevice('audiooutput',deviceId);if(live)setNotice(ok===false?'Selected speaker unavailable; using system audio.':'');}catch{if(live)setNotice('Selected speaker unavailable; using system audio.');}};
  room.on(RoomEvent.Connected,apply);if(room.state==='connected')void apply();
  return()=>{live=false;room.off(RoomEvent.Connected,apply)};
 },[room,deviceId]);
 return notice?<p className="nexus-output-notice" role="status">{notice}</p>:null;
}

function RememberLocalMedia({stateRef}){
 const room=useRoomContext();
 useEffect(()=>{
  const update=()=>{
   if(room.state!=='connected')return;
   const local=room.localParticipant;
   const enabled=source=>{const publication=local.getTrackPublication(source);return !!publication?.track&&!publication.isMuted;};
   stateRef.current={camera:enabled(Track.Source.Camera),microphone:enabled(Track.Source.Microphone)};
  };
  const events=[RoomEvent.Connected,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted];
  events.forEach(event=>room.on(event,update));update();
  return()=>events.forEach(event=>room.off(event,update));
 },[room,stateRef]);
 return null;
}

