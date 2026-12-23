import {T,LanguageSelect,useLocale} from './LocaleProvider';
import React,{useEffect,useRef,useState} from 'react';
import {Camera,CameraOff,Mic,MicOff,Volume2,Settings,ArrowLeft,Link2,ChevronDown,Video} from 'lucide-react';
import {cameraProfile} from './media-quality.mjs';
import {profileImage,avatarInitials} from './meeting-avatars.mjs';

// Local-only camera preview. It is never published and never captures the mic.
export default function MeetingPrejoin({user,roomId,prefs,onPrefsChange,loading,reconnecting,previewAllowed,audioOnly,onJoin,onBack,onSettings,shareUrl,onCopy,copyFeedback,error,passwordField,children}){
 const {t,locale}=useLocale();
 const [devices,setDevices]=useState([]);
 const [notice,setNotice]=useState('');
 const [preview,setPreview]=useState(false);
 const [captureLabel,setCaptureLabel]=useState('');
 const [imageFailed,setImageFailed]=useState(false);
 const [advanced,setAdvanced]=useState(false);
 const [restart,setRestart]=useState(0);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const videoRef=useRef(null),streamRef=useRef(null),generation=useRef(0);
 const enabled=previewAllowed&&!loading&&!reconnecting&&prefs.callCamEnabled!==false;
 const canOutput=typeof HTMLMediaElement!=='undefined'&&typeof HTMLMediaElement.prototype.setSinkId==='function';
 const camera=profileImage(user?.avatar);
 const change=(key,value)=>onPrefsChange(previous=>({...previous,[key]:value}));
 function release(){
  generation.current++;
  streamRef.current?.getTracks().forEach(track=>track.stop());
  streamRef.current=null;
  if(videoRef.current)videoRef.current.srcObject=null;
 }
 useEffect(()=>{
  let active=true;
  const refresh=()=>navigator.mediaDevices?.enumerateDevices?.().then(list=>{if(active)setDevices(list)}).catch(()=>{});
  refresh();navigator.mediaDevices?.addEventListener?.('devicechange',refresh);
  return()=>{active=false;navigator.mediaDevices?.removeEventListener?.('devicechange',refresh)};
 },[]);
 useEffect(()=>{
  release();setPreview(false);setNotice('');setCaptureLabel('');
  if(!enabled)return;
  const current=generation.current;
  const profile=cameraProfile(prefs.callQuality);
  if(!navigator.mediaDevices?.getUserMedia){setNotice('Camera preview is unavailable in this browser. You can join without video.');return;}
  navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:profile.width},height:{ideal:profile.height},frameRate:{ideal:profile.frameRate},...(prefs.callVideoDevice?{deviceId:{ideal:prefs.callVideoDevice}}:{})}}).then(stream=>{
   if(generation.current!==current){stream.getTracks().forEach(track=>track.stop());return;}
   streamRef.current=stream;if(videoRef.current){videoRef.current.srcObject=stream;videoRef.current.play().catch(()=>{});}
   setPreview(true);
   const actual=stream.getVideoTracks()[0]?.getSettings?.();
   if(actual?.width&&actual?.height)setCaptureLabel(`${actual.width} × ${actual.height}${actual.frameRate?` · ${Math.round(actual.frameRate)} FPS`:''}`);
   navigator.mediaDevices.enumerateDevices?.().then(list=>{if(generation.current===current)setDevices(list)}).catch(()=>{});
  }).catch(()=>{if(generation.current===current)setNotice('Camera preview unavailable. Check camera permissions or select another device.');});
  return release;
 },[enabled,prefs.callVideoDevice,prefs.callQuality,restart]);
 async function join(){release();setPreview(false);const joined=await onJoin();if(!joined&&mounted.current)setRestart(n=>n+1);}
 function back(){release();onBack();}
 function settings(){release();setPreview(false);onSettings();}
 function device(kind,field,label,Icon){
  const list=devices.filter(d=>d.kind===kind&&d.deviceId);
  return <label className="nexus-prejoin-device"><Icon size={17}/><select aria-label={t(label)} value={prefs[field]||''} onChange={e=>change(field,e.target.value)} disabled={loading||(kind==='audiooutput'&&!canOutput)}><option value="">{t(label)}: {t("default")}</option>{list.filter(d=>d.deviceId!=='default').map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||t(label)+' '+(i+1)}</option>)}</select><ChevronDown size={13}/></label>;
 }
 return <main className="nexus-prejoin">
  <header className="nexus-prejoin-header"><button type="button" onClick={back} className="nexus-prejoin-back"><ArrowLeft size={18}/> <T>Back</T></button><div className="nexus-prejoin-brand"><span><Video size={19}/></span> NovaNexus <small><T>Meetings</T></small></div><button type="button" onClick={settings} className="nexus-prejoin-back" aria-label={t("Meeting settings")}><Settings size={19}/></button></header>
  <div className="nexus-prejoin-grid">
   <section className="nexus-prejoin-media" aria-label={t("Camera and audio preview")}>
    <div className="nexus-prejoin-preview">
     <video ref={videoRef} autoPlay muted playsInline className={preview?'nexus-preview-visible':''} style={{transform:prefs.callMirror===false?'none':'scaleX(-1)'}}/>
     {!preview&&<div className="nexus-prejoin-avatar">{camera&&!imageFailed?<img src={camera} alt="" onError={()=>setImageFailed(true)}/>:<span>{avatarInitials(user?.name||'Member')}</span>}</div>}
     <span className="nexus-preview-label">{user?.name||'Member'} <small>{t('Local preview')}</small></span>
     <div className="nexus-preview-controls">
      <button type="button" aria-label={t(prefs.callMicEnabled===false?'Enable microphone on join':'Mute microphone on join')} aria-pressed={prefs.callMicEnabled!==false} disabled={audioOnly} onClick={()=>change('callMicEnabled',prefs.callMicEnabled===false)}>{prefs.callMicEnabled===false?<MicOff size={21}/>:<Mic size={21}/>}</button>
      <button type="button" aria-label={t(prefs.callCamEnabled===false?'Turn camera on':'Turn camera off')} aria-pressed={prefs.callCamEnabled!==false} disabled={audioOnly} onClick={()=>change('callCamEnabled',prefs.callCamEnabled===false)}>{prefs.callCamEnabled===false?<CameraOff size={21}/>:<Camera size={21}/>}</button>
     </div>
    </div>
    <div className="nexus-prejoin-devices">{device('audioinput','callAudioDevice','Microphone',Mic)}{device('audiooutput','callSpeakerDevice','Speakers',Volume2)}{device('videoinput','callVideoDevice','Camera',Camera)}</div>
    <p className="nexus-prejoin-note">{t(notice||(!canOutput?'Speaker selection is managed by your browser or device.':'Your preview is private until you join.'))}</p>
   </section>
   <section className="nexus-prejoin-join" dir={locale==='ar'?'rtl':'ltr'}>
    <LanguageSelect/>
    <span className="nexus-prejoin-eyebrow"><T>Meeting lobby</T></span>
    <h1><T>Ready when you are.</T></h1><p>{t('Meeting')} <strong>{roomId}</strong></p>
    <div className="nexus-prejoin-summary">{preview&&captureLabel&&<span>{t('Camera')}: {captureLabel}</span>}<span>{t(prefs.callMicEnabled===false?'Microphone muted':'Microphone on')}</span><span>{t(prefs.callCamEnabled===false?'Camera off':'Camera on')}</span></div>
    {reconnecting&&<p role="status" className="nexus-prejoin-alert">{t('Reconnecting to your meeting…')}</p>}
    {error&&<p role="alert" className="nexus-prejoin-alert">{t(error)}</p>}
    {passwordField}
    <button type="button" onClick={join} disabled={loading||reconnecting} className="nexus-prejoin-primary">{t(loading?'Connecting…':'Join meeting')}</button>
    <button type="button" onClick={onCopy} className="nexus-prejoin-secondary" title={shareUrl}><Link2 size={17}/> <T>Copy invitation link</T></button>
    {copyFeedback&&<p role="status" className="nexus-prejoin-note">{t(copyFeedback)}</p>}
    {children&&<button type="button" className="nexus-prejoin-advanced" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{t('Meeting details')} <ChevronDown size={17}/></button>}
    {advanced&&<div className="nexus-prejoin-details">{children}</div>}
   </section>
  </div>
 </main>;
}
