import React,{useEffect,useRef,useState} from 'react';
import {Camera,Mic,ShieldCheck} from 'lucide-react';
import {useLocale,LanguageSelect} from './LocaleProvider';
import {requiredPermissions,rememberPermission,forgetPermission,permissionDecision} from './meeting-permissions.mjs';
function browserStorage(){try{return window.localStorage;}catch{return undefined;}}

// A permission grant is not a decision to publish media. Preserve the user's
// existing camera/microphone join preferences; stop all test tracks immediately.
export default function MeetingPermissionPrompt({audioOnly=false,onContinue,onCancel}){
 const {t,locale}=useLocale();
 const [checking,setChecking]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const live=useRef(true),started=useRef(false),continueRef=useRef(onContinue);
 continueRef.current=onContinue;
 useEffect(()=>{
  live.current=true;let current=true;
  async function check(){
   const decision=await permissionDecision({names:requiredPermissions(audioOnly),query:name=>navigator.permissions.query({name}),storage:browserStorage()});
   if(!current)return;
   if(decision==='continue'){continueRef.current();return;}
   setChecking(false);
  }
  void check();return()=>{current=false;live.current=false;};
 },[audioOnly]);
 async function request(){
  if(started.current)return;started.current=true;setBusy(true);setNotice('');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('unsupported');
   const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:!audioOnly});
   stream.getTracks().forEach(t=>t.stop());
   if(live.current){rememberPermission(browserStorage(),requiredPermissions(audioOnly));continueRef.current();}
  }catch(e){
   if(e.name==='NotAllowedError'||e.name==='SecurityError')forgetPermission(browserStorage(),requiredPermissions(audioOnly));
   if(live.current)setNotice(e.name==='NotAllowedError'||e.name==='SecurityError'?'Access was not granted. Open your browser site settings, allow camera and microphone, then retry. You can also continue without granting access.': 'Camera or microphone access is unavailable. Check your connected devices and browser settings, or continue without granting access.');
  }finally{started.current=false;if(live.current)setBusy(false);}
 }
 if(checking)return null;
 return <main className="nexus-waiting-page"><section className="nexus-waiting-card" lang={locale} dir={locale==='ar'?'rtl':'ltr'} role="dialog" aria-modal="true" aria-labelledby="nexus-permission-title">
  <div className="nexus-waiting-label">NovaNexus {t('Meetings')}</div>
  <LanguageSelect/>
  <div style={{display:'flex',justifyContent:'center',gap:16,margin:'12px 0'}}><ShieldCheck size={32}/></div>
  <h1 id="nexus-permission-title">{t("Allow meeting permissions")}</h1>
  {checking?<p role="status">{t("Checking browser permissions…")}</p>:<>
   <p>{t(audioOnly?'Allow access to your microphone so you can participate in the meeting. Your browser may ask you to confirm.':'Allow access to your camera and microphone so you can participate in the meeting. Your browser may ask you to confirm.')}</p>
   <div style={{display:'flex',justifyContent:'center',gap:20,margin:'16px 0'}}>
    {!audioOnly&&<span><Camera size={22}/> {t("Camera")}</span>}<span><Mic size={22}/> {t("Microphone")}</span>
   </div>
   <p className="text-sm">{t("Granting access does not turn on your camera or microphone in the meeting. Your existing join preferences stay unchanged.")}</p>
   {notice&&<p role="alert">{t(notice)}</p>}
   <button type="button" disabled={busy} onClick={request}>{busy?t('Waiting for browser permission…'):t('Allow all permissions')}</button>
   <button type="button" disabled={busy} onClick={()=>continueRef.current(false)}>{t("Continue without granting access")}</button>
  </>}
  <button type="button" onClick={onCancel}>{t("Cancel")}</button>
 </section></main>;
}
