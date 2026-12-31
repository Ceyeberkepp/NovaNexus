import {T,LanguageSelect,useLocale} from './LocaleProvider';
import React,{useEffect,useRef,useState} from 'react';
import {Camera,Mic,Monitor,Sliders,Shield,RefreshCw} from 'lucide-react';
import {readChatPreferences} from './ChatPreferences';
import {Track} from 'livekit-client';
import {cameraPreviewConstraints,androidCameraDevice} from './media-quality.mjs';
import {cameraOptions,preferHardwareH264,actualPublishOptions,cameraOperationPending,runCameraOperation} from './camera-options.mjs';

const input='w-full rounded-xl bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm text-white';
export default function VideoSettings({userId,settings,onSave,onClose,room}){
 const {t:tr,locale}=useLocale();
 const [form,setForm]=useState({...settings});
 const [tab,setTab]=useState('video');
 const [devices,setDevices]=useState([]);
 const [preview,setPreview]=useState(null);
 const [notice,setNotice]=useState('');
 const [saving,setSaving]=useState(false);
 const videoRef=useRef(null);
 const streamRef=useRef(null);
 useEffect(()=>{let live=true;navigator.mediaDevices?.enumerateDevices?.().then(d=>{if(live)setDevices(d)}).catch(()=>{});return()=>{live=false;streamRef.current?.getTracks().forEach(t=>t.stop())};},[]);
 useEffect(()=>{if(videoRef.current)videoRef.current.srcObject=preview;},[preview]);
 function update(key,value){setForm(p=>({...p,[key]:value}));}
 async function save(){
  if(saving)return;setSaving(true);setNotice('');
  const revised={...readChatPreferences(userId),...form,callCameraModeVersion:1};
  try{
   const local=room?.localParticipant;
   if(cameraOperationPending(local))throw Error('Camera is starting. Wait a moment and try again.');
   const pub=local?.getTrackPublication(Track.Source.Camera);
   const qualityChanged=revised.callQuality!==settings.callQuality||revised.callVideoPriority!==settings.callVideoPriority||revised.callSingleStream!==settings.callSingleStream||revised.callFrameRate!==settings.callFrameRate;
   // An explicit quality change republishes only the camera, not the room,
   // audio or screen sharing. Keep the existing camera if the change fails.
   if(room?.state==='connected'&&pub?.track&&pub.isMuted&&qualityChanged){
    // Discard only the muted camera publication; do not turn the camera on.
    // The next explicit camera toggle uses the newly selected capture profile.
    await runCameraOperation(local,()=>local.unpublishTrack(pub.track,true));
   }else if(room?.state==='connected'&&pub?.track&&!pub.isMuted&&qualityChanged){
    const track=pub.track;
    const next=cameraOptions(revised,preferHardwareH264()),previous=cameraOptions(settings,preferHardwareH264());
    if(typeof track.restartTrack!=='function')throw Error('Camera resolution cannot be changed on this device while connected.');
    streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setPreview(null);
    await runCameraOperation(local,async()=>{
    let unpublished=false;
    try{
     await local.unpublishTrack(track,false);unpublished=true;
     await track.restartTrack(next.capture);
     await local.publishTrack(track,actualPublishOptions(revised,track));
    }catch(error){
     if(unpublished){
      try{await track.restartTrack(previous.capture);}catch{}
      try{await local.publishTrack(track,actualPublishOptions(settings,track));}catch{}
     }
     throw Error('Camera quality change failed: '+(error?.message||'please try again'));
    }
    });
   }
   localStorage.setItem('novanexus.chat.'+userId,JSON.stringify(revised));
   onSave(revised);onClose();
  }catch(e){setNotice(e.message||'Unable to save video settings');}
  finally{setSaving(false);}
 }
 async function cameraTest(){
  setNotice('');
  streamRef.current?.getTracks().forEach(t=>t.stop());
  try{
   // Opening a second camera capture on iOS can interrupt the live camera.
   if(cameraOperationPending(room?.localParticipant))throw Error('Camera is starting. Wait a moment and try again.');
   const pub=room?.localParticipant.getTrackPublication(Track.Source.Camera);
   const active=pub&&!pub.isMuted?pub.track?.mediaStreamTrack:null;
   let stream;
   if(active?.readyState==='live'){stream=new MediaStream([active]);streamRef.current=null;}
   else{
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:cameraPreviewConstraints(form)});
    streamRef.current=stream;
   }
   setPreview(stream);
   const actual=stream.getVideoTracks()[0]?.getSettings();
   if(actual?.width&&actual?.height)setNotice(`Actual camera capture: ${actual.width} × ${actual.height}${actual.frameRate?` at ${Math.round(actual.frameRate)} FPS`: ''} (local capture, not received quality).`);
   const updated=await navigator.mediaDevices.enumerateDevices();setDevices(updated);
  }catch(e){setNotice('Could not start camera preview: '+e.message);}
 }
 async function selectDevice(kind,value){
  const field={audioinput:'callAudioDevice',videoinput:'callVideoDevice',audiooutput:'callSpeakerDevice'}[kind];
  update(field,value);
  if(room)try{if(kind==='videoinput'&&cameraOperationPending(room.localParticipant))throw Error('Camera is already changing. Try again.');const changed=kind==='videoinput'?await runCameraOperation(room.localParticipant,async()=>{
    if(androidCameraDevice()&&(!value||value==='default')){
     const pub=room.localParticipant.getTrackPublication(Track.Source.Camera);
     if(pub?.track&&!pub.isMuted){
      const previous=pub.track.mediaStreamTrack?.getSettings?.().deviceId||form.callVideoDevice;
      try{await pub.track.restartTrack(cameraOptions({...form,callVideoDevice:''}).capture);}
      catch(error){if(previous)try{await pub.track.restartTrack(cameraOptions({...form,callVideoDevice:previous}).capture);}catch{}throw error;}
     }
     return true;
    }
    return room.switchActiveDevice(kind,value||'default');
   }):await room.switchActiveDevice(kind,value||'default');if(changed===false)throw Error('Device selection not supported');setNotice('Active '+kind+' changed.');}
  catch(e){setNotice('Device change failed: '+e.message);}
 }
 function switchable(key,title,detail){return <label className="flex items-center justify-between gap-4 border-b border-white/10 py-5 text-sm"><span><strong className="block">{tr(title)}</strong><small className="block mt-1 text-zinc-400">{tr(detail)}</small></span><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={form[key]!==false} onChange={e=>update(key,e.target.checked)}/></label>}
 function deviceSelect(kind,title){
  const list=devices.filter(d=>d.kind===kind&&!(kind==='videoinput'&&d.deviceId==='default'));
  const field={audioinput:'callAudioDevice',videoinput:'callVideoDevice',audiooutput:'callSpeakerDevice'}[kind];
  return <label className="block space-y-2 text-sm font-medium">{tr(title)}<select className={input} value={kind==='videoinput'&&form[field]==='default'?'':form[field]||''} onChange={e=>selectDevice(kind,e.target.value)}><option value="">{tr(kind==='videoinput'&&androidCameraDevice()?'Front camera (auto)':"System default")}</option>{list.map((d,i)=><option key={d.deviceId||i} value={d.deviceId}>{d.label||tr(title)+' '+(i+1)}</option>)}</select></label>;
 }
 return <div role="dialog" aria-modal="true" aria-label={tr("Video conference settings")} dir={locale==='ar'?'rtl':'ltr'} className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-3 md:p-6">
  <div className="flex max-h-[90vh] min-h-[580px] w-full max-w-5xl overflow-hidden rounded-2xl border border-zinc-700 bg-[#1e1e1e] text-zinc-100 shadow-2xl">
   <nav className="hidden w-48 shrink-0 space-y-2 border-r border-zinc-700 bg-[#252526] p-5 md:block"><h2 className="mb-7 font-black">{tr("Meeting Settings")}</h2>{[['devices','Devices',Sliders],['audio','Audio',Mic],['video','Video',Camera],['recording','Recording',Monitor],['advanced','Advanced',Shield]].map(([key,label,Icon])=><button key={key} onClick={()=>setTab(key)} className={'flex w-full gap-3 rounded-xl p-3 text-left text-xs font-bold '+(tab===key?'bg-zinc-700 text-white':'text-zinc-400 hover:bg-zinc-800')}><Icon size={16}/>{tr(label)}</button>)}</nav>
   <div className="flex min-w-0 flex-1 flex-col">
    <header className="flex items-center justify-between border-b border-zinc-700 p-5"><div className="flex gap-3 items-center"><h2 className="font-black capitalize">{tr('{tab} Settings').replace('{tab}',tr(tab.charAt(0).toUpperCase()+tab.slice(1)))}</h2><select className={input+' md:hidden'} value={tab} onChange={e=>setTab(e.target.value)}>{['devices','audio','video','recording','advanced'].map(t=><option key={t} value={t}>{tr(t.charAt(0).toUpperCase()+t.slice(1))}</option>)}</select></div><button onClick={onClose} className="p-2 hover:bg-zinc-800 rounded-lg">✕</button></header>
    <div className="flex-1 overflow-y-auto p-6 md:p-9 space-y-5">
     {tab==='devices'&&<><h3 className="font-bold">{tr("Camera and audio devices")}</h3><p className="text-xs text-zinc-400">Select devices before joining or switch active devices while connected. Browser permission may be required.</p>{deviceSelect('videoinput','Camera')}<button onClick={cameraTest} className="rounded-lg border border-indigo-500 px-4 py-2 text-xs font-bold text-indigo-200">{tr("Test Camera")}</button>{preview&&<video ref={videoRef} autoPlay playsInline muted className="mt-3 max-h-48 w-full rounded-xl bg-black object-contain"/>}</>}
     {tab==='audio'&&<>{deviceSelect('audioinput','Microphone')}{deviceSelect('audiooutput','Speakers / Output Device')}{switchable('callMicEnabled','Microphone on when joining','Your personal default; you can mute in the meeting.')}{switchable('callNoiseSuppression','Noise suppression','Browser audio processing; applies to new capture.')}{switchable('callEchoCancellation','Echo cancellation','Browser audio processing; applies to new capture.')}<p className="text-xs text-zinc-400">In-call mute controls remain in the toolbar. On browsers without output selection, use the operating system audio controls.</p></>}
     {tab==='video'&&<>{switchable('callCamEnabled','Camera on when joining','Your default camera state at the start of a call.')}<label className="block text-sm">{tr("Preferred camera resolution")}<select className={input+' mt-2'} value={form.callQuality||'auto'} onChange={e=>update('callQuality',e.target.value)}><option value="auto">Auto – Full HD (up to 1080p)</option><option value="360p">360p – low bandwidth</option><option value="720p">720p – HD</option><option value="1080p">1080p – Full HD</option><option value="1440p">1440p – QHD</option><option value="2160p">2160p – 4K UHD</option></select></label><p className="text-xs text-zinc-400">Saving a resolution or motion-priority change updates your active camera without ending the meeting. 1440p and 4K require compatible capture, encoding and network capacity. A 720p webcam cannot capture native 1440p.</p><label className="flex items-center justify-between gap-4 border-b border-white/10 py-5 text-sm"><span><strong className="block">{tr("Camera streaming mode")}</strong><small className="block mt-1 text-zinc-400">Auto uses a single camera encoding on phones and simulcast on desktops. Congestion control remains active.</small></span><select className={input} value={form.callSingleStream==null?'auto':form.callSingleStream?'single':'multi'} onChange={e=>update('callSingleStream',e.target.value==='auto'?null:e.target.value==='single')}><option value="auto">{tr("Auto")}</option><option value="single">{tr("Single-stream HD")}</option><option value="multi">{tr("Simulcast")}</option></select></label><label className="block text-sm">{tr("Media connection mode")}<select className={input+' mt-2'} value={form.callPeerConnectionMode||'auto'} onChange={e=>update('callPeerConnectionMode',e.target.value)}><option value="auto">Auto — existing connection behavior</option><option value="separate">Separate upload and download (bandwidth troubleshooting)</option><option value="shared">{tr("Shared connection")}</option></select></label><p className="text-xs text-zinc-400">Applies when joining the next meeting. Separate connections isolate publisher and subscriber feedback; they do not bypass congestion control.</p><label className="block text-sm">{tr("Media network route")}<select className={input+' mt-2'} value={form.callMediaRoute||'auto'} onChange={e=>update('callMediaRoute',e.target.value)}><option value="auto">{tr("Auto — normal ICE selection")}</option><option value="relay">{tr("Prefer TURN relay — allow direct fallback")}</option><option value="relay-only">{tr("TURN only — no direct fallback")}</option></select></label><p className="text-xs text-zinc-400">Applies to the next meeting, not the active call. Relay mode requires a reachable authenticated TURN server. Prefer TURN permits automatic direct fallback. TURN only requires relay on every connection attempt and may fail if TURN is unavailable. Call health shows requested policy and actual selected route.</p><label className="block text-sm">{tr("Camera frame rate")}<select className={input+' mt-2'} value={form.callFrameRate||'auto'} onChange={e=>update('callFrameRate',e.target.value)}><option value="auto">{tr("Auto — stable 30 FPS")}</option><option value="30">30 FPS</option><option value="60">{tr("Up to 60 FPS (supported devices)")}</option></select></label><p className="text-xs text-zinc-400">60 FPS is a capture target, not a guarantee. Actual capture and network congestion determine delivered frame rate.</p><label className="block text-sm">{tr("Video motion / clarity priority")}<select className={input+' mt-2'} value={form.callVideoPriority||'balanced'} onChange={e=>update('callVideoPriority',e.target.value)}><option value="balanced">{tr("Balanced – preserve detail and motion")}</option><option value="detail">{tr("Sharpness – prioritize resolution")}</option><option value="motion">{tr("Smooth motion – prioritize frame rate")}</option></select></label><p className="text-xs text-zinc-400">The encoder still adapts to available bandwidth. Sharpness may reduce frame rate; smooth motion may reduce resolution.</p><label className="flex items-center justify-between gap-4 border-b border-white/10 py-5 text-sm"><span><strong className="block">{tr("Video enhancement")}</strong><small className="block mt-1 text-zinc-400">Optional local contrast and desktop sharpening of received camera video. Does not change the outgoing feed or recover lost detail. For experimental neural upscaling, use the separate AI option.</small></span><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={form.callVideoEnhance===true} onChange={e=>update('callVideoEnhance',e.target.checked)}/></label><label className="flex items-center justify-between gap-4 border-b border-white/10 py-5 text-sm"><span><strong className="block">{tr("AI video enhancement (experimental)")}</strong><small className="block mt-1 text-zinc-400">On-device neural super-resolution for one low-resolution incoming camera. Requires the optional server model and a fast browser; automatically falls back to the original live stream if unsupported or slow. No frames leave your device.</small></span><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={form.callAiEnhance===true} onChange={e=>update('callAiEnhance',e.target.checked)}/></label>{switchable('callMirror','Mirror local preview','Affects your own video preview only; remote participants see the normal feed.')}</>}
     {tab==='recording'&&<><h3 className="font-bold">{tr("Meeting recording")}</h3><p className="text-sm text-zinc-300">Server-side recording and transcription require an egress service and retention policy; not enabled yet.</p><p className="text-xs text-zinc-500">You can use your browser or operating system screen recorder independently, but it is not managed by NovaNexus. No fake recording switch is displayed.</p></>}
     {tab==='advanced'&&<><label className="flex items-center justify-between gap-4 text-sm"><span><strong className="block">{tr("Meeting room background color")}</strong><small className="text-zinc-400">Changes your meeting canvas, not your camera image.</small></span><input type="color" aria-label={tr("Meeting room background color")} value={/^#[0-9a-f]{6}$/i.test(form.callRoomBackground||'')?form.callRoomBackground:'#090a0c'} onChange={e=>update('callRoomBackground',e.target.value)}/></label><button type="button" className="text-xs underline" onClick={()=>update('callRoomBackground','#090a0c')}>{tr("Restore default background")}</button><h3 className="font-bold">{tr("Advanced conference controls")}</h3><div className="space-y-4 text-sm">{['Grid and speaker layouts: available in the LiveKit conference controls','In-room chat and participant list: available in the conference toolbar','Screen sharing: available through the conference toolbar','Breakout rooms: requires host orchestration; not enabled','Remote control: requires permission protocol; not enabled','Guest waiting room and approval: not enabled','Background blur and virtual backgrounds: need a media effects processor'].map(x=><div key={x} className="rounded-xl border border-zinc-700 p-4">{x}</div>)}</div></>}
     {notice&&<p role="status" className="rounded-lg bg-amber-900/30 p-3 text-xs text-amber-200">{tr(notice)}</p>}
    </div>
    <footer className="flex justify-end gap-3 border-t border-zinc-700 p-5"><button className="rounded-xl px-5 py-2 text-sm hover:bg-zinc-800" onClick={onClose}><T>Cancel</T></button><button onClick={save} disabled={saving} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold disabled:opacity-50">{tr(saving?'Applying…':'Save Settings')}</button></footer>
   </div>
  </div>
 </div>;
}
