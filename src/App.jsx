import {uploadResumable,maxResumableBytes,fetchTransferCapability} from './resumable-attachments.mjs';
import {chatStickers,makeStickerFile} from './chat-stickers.mjs';
import ChatGifPicker from './ChatGifPicker';
import ChatDocumentPreview from './ChatDocumentPreview';
import {GiphyMessage,useGiphyConfig} from './GiphyChat';
import {gifReference} from './giphy-chat.mjs';
import {filterDirectChatMessages,normalizeDirectChatQuery} from './direct-chat-search.mjs';
import {makeChatGifFile} from './chat-gifs.mjs';
import CalendarEventDialog from './CalendarEventDialog';
import {calendarInvitation} from './calendar-invite.mjs';
import {chatMeetingDraft,chatCallRecipient} from './chat-meeting-actions.mjs';
import {calendarWeekdays} from './calendar-locales.mjs';
import {layoutCalendarDay} from './calendar-overlap.mjs';
import {T,LanguageSelect,useLocale} from './LocaleProvider';
import PersonalMeeting from './PersonalMeeting';
import DesktopOverview from './DesktopOverview';
import MobileOverview from './MobileOverview';
import React, { useState, useEffect, useRef } from 'react';
import MeetingRoom from './MeetingRoom';
import {liveKitSignalingOrigin} from './meeting-origin.mjs';
import CallNotifications from './CallNotifications';
import WorkspaceGroupHub from './WorkspaceGroupHub';
import useGroupUnread from './useGroupUnread';
import WorkspaceApps,{useWorkspaceApps,WorkspaceAppPins} from './WorkspaceApps';
import useUnreadMessages from './useUnreadMessages';
import {saveMeetingResume,readMeetingResume,clearMeetingResume} from './meeting-resume.mjs';
import {usePresence} from './usePresence';
import {PresenceBadge,PresenceSelect} from './PresenceBadge';
import CallsPanel from './CallsPanel';
import AdminConsole from './AdminConsole';
import AccountSecurity from './AccountSecurity';
import TermsConsent from './TermsConsent';
import WorkspaceAssistant from './WorkspaceAssistant';
import ChatPreferences,{readChatPreferences,chatThemes,chatBackgrounds} from './ChatPreferences';
import { signIn, getSession, rotateInitialPassword, fetchUsers, provisionUser, signOut, getMessages, postMessage, editMessage, getCalendarEvents, postCalendarEvent, updateCalendarEvent, deleteCalendarEvent } from './auth-client';
import { 
  Sparkles, ShieldCheck, Video, Users, Calendar, LogOut, Shield, Activity, LayoutGrid, Plus, 
  Link as LinkIcon, Monitor, Lock, AlertTriangle, Mic, MicOff, Camera, 
  CameraOff, PhoneOff, RefreshCw, Eye, Disc, 
  Square, MonitorUp, X, Settings, Sliders, 
  ImageIcon, UploadCloud, MessageSquare, Send, Clock, 
  Trash2, Copy, Layers, ArrowRight, UserPlus, MessageCircle, Hash, Star,
  ChevronRight, Phone, Mail, Loader2, MoreVertical, User as UserIcon,
  RotateCcw, CheckSquare, Search, Play, Pause, Square as Stop, Command, Share2, Pin,
  Bell, Layout, Cpu, PhoneCall, Edit2, Globe, Cake, Key, Briefcase, FileText,
  FileImage, Globe as GlobeIcon, AlertCircle, CheckCircle, Filter, Download, ArrowLeft, Menu,
  BellOff, EyeOff, FolderPlus, UserPlus as UserPlusIcon, Bot, ChevronLeft, UserMinus, Maximize, Grid,
  ChevronDown, Megaphone, Radio, Tv, MapPin, AlignLeft, Type, Repeat, List, CornerUpLeft, CornerUpRight, Bold, Italic, Underline
} from 'lucide-react';

// Legacy prototype components retain empty collections for compatibility.
// Live account directories, policy groups, meetings and audit records load from APIs.
const MOCK_POLICIES = [];
const MOCK_LOGS = [];

// --- ERROR BOUNDARY ---
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 p-6 text-center font-sans text-slate-800">
        <AlertTriangle size={48} className="text-red-500 mb-4"/>
        <h1 className="text-xl font-bold text-slate-800">System Resync Required</h1>
        <button onClick={() => window.location.reload()} className="mt-4 px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg">Refresh Application</button>
      </div>
    );
    return this.props.children;
  }
}

// --- HELPERS & COMPONENTS ---
const getDevices = async () => {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return { 
        audioInput: devices.filter(d => d.kind === 'audioinput'), 
        videoInput: devices.filter(d => d.kind === 'videoinput') 
    };
  } catch (e) { 
      return { audioInput: [], videoInput: [] }; 
  }
};

const UserAvatar = ({ name, src, className, onClick }) => {
  const initials = name ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'U';
  return (
    <div onClick={onClick} className={`flex items-center justify-center bg-indigo-600 text-white font-bold rounded-full cursor-pointer hover:scale-105 transition-all shadow-sm overflow-hidden ${className}`}>
        {src ? <img src={src} className="w-full h-full object-cover" alt={name} /> : <span className="tracking-tighter">{initials}</span>}
    </div>
  );
};

const NavItem = ({ icon, label, active, onClick, collapsed, unread=0 }) => (
  <button onClick={onClick} className={`w-full flex items-center ${collapsed ? 'justify-center' : 'px-4'} py-3 rounded-xl transition-all mb-1 ${active ? 'bg-indigo-50 text-indigo-600 shadow-sm font-bold' : 'text-slate-400 hover:bg-slate-50'}`}>
    <span className="relative">{React.cloneElement(icon, { size: 18 })}{unread>0&&<span aria-label={unread+" unread messages"} className="absolute -top-2 -right-2 rounded-full bg-rose-600 px-1 text-[9px] text-white">{unread>99?"99+":unread}</span>}</span>
    {!collapsed && <span className="ml-3 text-[11px] font-black uppercase tracking-wider"><T>{label}</T></span>}
  </button>
);

// --- AUTH SCREEN ---
const AuthScreen = ({ setUser, setView, prefilledRoom, inviteRoom, onGuestJoin }) => {
  const {t,locale}=useLocale();
  const [email, setEmail] = useState(''); 
  const [password, setPassword] = useState('');
  const [mfaPending,setMfaPending]=useState(false);
  const [mfaCode,setMfaCode]=useState('');
  const [branding,setBranding] = useState({workspace_name:'Nexus Workspace'});
  useEffect(()=>{let live=true;fetch('/api/branding').then(r=>r.json()).then(d=>{if(live&&d.branding){setBranding(d.branding);document.title=d.branding.workspace_name||'NovaNexus';if(d.branding.favicon){let link=document.querySelector('link[rel="icon"]');if(!link){link=document.createElement('link');link.rel='icon';document.head.appendChild(link);}link.href=d.branding.favicon;}}}).catch(()=>{});return()=>{live=false;};},[]);
  const [activeTab, setActiveTab] = useState(prefilledRoom?'join':'login'); 
  const [guestName, setGuestName] = useState('');
  const [guestPassword,setGuestPassword] = useState('');
  const [meetingId, setMeetingId] = useState(prefilledRoom || '');
  const [loading, setLoading] = useState(false);
  const [guestInfo,setGuestInfo]=useState(null);
  const [checkingMeeting,setCheckingMeeting]=useState(false);
  const [lookupRetry,setLookupRetry]=useState(0);
  const autoInvite=useRef('');
  const generatedGuest=useRef('Guest '+String(1000+(crypto.getRandomValues(new Uint32Array(1))[0]%9000)));
  const directInvite=!!inviteRoom&&meetingId===inviteRoom;

  // Update state when props change (for deep linking)
  useEffect(() => {
    if (prefilledRoom) {
      setActiveTab('join');
      setMeetingId(prefilledRoom);
    }
  }, [prefilledRoom]);

  const [authError, setAuthError] = useState('');
  useEffect(()=>{
    setGuestInfo(null);setGuestPassword('');setCheckingMeeting(false);
    if(activeTab!=='join'||!/^[0-9]{8}$/.test(meetingId))return;
    let live=true;const controller=new AbortController();
    setCheckingMeeting(true);setAuthError('');
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch('/api/meetings/guest-info?room='+encodeURIComponent(meetingId),{cache:'no-store',signal:controller.signal});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||'Meeting unavailable');
        if(!live)return;
        setGuestInfo({room:meetingId,passwordRequired:data.passwordRequired===true});
        if(directInvite&&data.passwordRequired===false&&autoInvite.current!==meetingId){
          autoInvite.current=meetingId;
          onGuestJoin(meetingId,generatedGuest.current,{guest:true,autoJoin:true});
        }
      }catch(e){if(live&&e.name!=='AbortError')setAuthError(e.message||'Unable to check meeting');}
      finally{if(live)setCheckingMeeting(false);}
    },directInvite?0:300);
    return()=>{live=false;clearTimeout(timer);controller.abort();};
  },[meetingId,activeTab,directInvite,lookupRetry]);
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (activeTab === 'join') {
      if(!/^[0-9]{8}$/.test(meetingId)){setAuthError('Enter an 8-digit meeting number.');return;}
      if(!guestInfo||guestInfo.room!==meetingId){setAuthError('Meeting information is not available. Recheck the meeting ID.');return;}
      if(guestInfo.passwordRequired&&!guestPassword){setAuthError('Enter the meeting password.');return;}
      const name=guestName.trim()||generatedGuest.current;
      if([...name].length<2||[...name].length>80){setAuthError('Enter a display name from 2 to 80 characters.');return;}
      onGuestJoin(meetingId,name,{guest:true,autoJoin:directInvite,password:guestInfo.passwordRequired?guestPassword:'',passwordRequired:guestInfo.passwordRequired});
      return;
    }
    setLoading(true);
    try {
      const result = await signIn(email, password,mfaCode);
      setUser(result.user);
      setMfaCode('');setMfaPending(false);setPassword('');
      setView(result.user.must_change_password ? 'change-password' : result.user.terms_required ? 'terms' : (prefilledRoom&&/^[0-9]{8}$/.test(prefilledRoom)?'meeting':'dashboard'));
    } catch (error) {
      if(error.message==='MFA_REQUIRED'){setMfaPending(true);setAuthError('Authenticator code required to finish signing in.');}
      else {setAuthError(error.message || 'Sign-in failed');if(error.message==='Invalid credentials'){setMfaPending(false);setMfaCode('');}}
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="nexus-mobile-login relative min-h-[100dvh] w-full bg-[#f0f4f8] flex flex-col items-center justify-center p-3 sm:p-4 font-sans text-slate-800 bg-gradient-to-br from-sky-200 via-indigo-100 to-purple-200">
      {/* Overlay */}
      <div className="absolute inset-0 pointer-events-none bg-white/40 backdrop-blur-3xl"></div>

      <div className="bg-white rounded-[1.5rem] shadow-2xl w-full max-w-[400px] my-auto shrink-0 overflow-hidden relative z-10 animate-in fade-in zoom-in duration-300">
        
        {/* Branding Header */}
        <div className="pt-5 pb-3 px-4 text-center">
            {branding.login_logo
              ? <img src={branding.login_logo} alt={branding.workspace_name||'Nexus Workspace'} className="mx-auto mb-2 block h-16 w-full max-w-[280px] object-contain"/>
              : <img src="/nexus-workspace-logo.svg" alt="Nexus Workspace by Nova" className="mx-auto mb-2 block h-16 w-full max-w-[280px] object-contain"/>}
            <p className="text-slate-500 text-sm font-medium">{t("Connect, Collaborate, Create.")}</p><div className="flex justify-center mt-3"><LanguageSelect/></div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-100">
            <button onClick={() => setActiveTab('join')} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${activeTab === 'join' ? 'text-indigo-600 border-indigo-600' : 'text-slate-400 border-transparent hover:text-slate-600'}`}><T>Join Meeting</T></button>
            <button onClick={() => setActiveTab('login')} className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${activeTab === 'login' ? 'text-indigo-600 border-indigo-600' : 'text-slate-400 border-transparent hover:text-slate-600'}`}><T>Member Login</T></button>
        </div>

        {prefilledRoom && <div className="mx-7 mt-4 rounded-xl bg-indigo-50 p-3 text-xs text-indigo-800">{t('Invitation to meeting {id}. No account required.').replace('{id}',prefilledRoom)}</div>}
        {authError && <p role="alert" className="mx-8 mt-4 text-sm text-red-700">{t(authError)}</p>}
              {/* Form Section */}
        <div className="p-4 sm:p-6">
            <form dir={locale==='ar'?'rtl':'ltr'} onSubmit={handleLogin} className="space-y-3">
            {activeTab === 'join' ? (
                <div className="space-y-3 animate-in slide-in-from-right-4 duration-300">
                    <div>
                        <div className="text-xs text-slate-500 mb-2">{t(directInvite?'Your invitation is ready. You can change your display name once inside the meeting.':'Enter the meeting ID. You can use a temporary guest name and change it in the meeting.')}</div>

                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">{t("Meeting ID")}</label>
                        <input type="text" placeholder="12345678" value={meetingId} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-sm text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-200 transition-all placeholder:text-slate-300" onChange={e => setMeetingId(e.target.value)} />
                    </div>
                    {!directInvite&&<label className="block text-xs font-bold text-slate-600">{t('Display name (optional)')}
                      <input type="text" maxLength={80} value={guestName} onChange={e=>setGuestName(e.target.value)} placeholder={generatedGuest.current} className="mt-2 w-full rounded-xl border border-slate-200 p-3"/>
                    </label>}
                    {guestInfo?.room===meetingId&&guestInfo.passwordRequired&&<label className="block text-xs font-bold text-slate-600">{t('Meeting password')}
                      <input type="password" autoComplete="off" maxLength={128} required value={guestPassword} onChange={e=>setGuestPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 p-3"/>
                    </label>}
                    {!checkingMeeting&&!guestInfo&&/^[0-9]{8}$/.test(meetingId)&&<button type="button" onClick={()=>setLookupRetry(v=>v+1)} className="text-xs font-semibold text-indigo-700">{t("Check meeting again")}</button>}
                    <button type="submit" disabled={loading||checkingMeeting||guestInfo?.room!==meetingId} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all text-sm flex items-center justify-center mt-2 disabled:opacity-50">{t(checkingMeeting?'Checking invitation…':loading?'Joining…':'Join as guest')}</button>
                </div>
            ) : (
                <div className="space-y-3 animate-in slide-in-from-left-4 duration-300">
                    <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">{t("Username or Email")}</label>
                        <input type="text" placeholder="admin or user@email.com" value={email} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-sm text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-200 transition-all placeholder:text-slate-300" onChange={e => setEmail(e.target.value)} />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2"><T>Password</T></label>
                        <input type="password" placeholder="••••••••" value={password} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-sm text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-200 transition-all placeholder:text-slate-300" onChange={e => setPassword(e.target.value)} />
                    </div>
{mfaPending&&<div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 space-y-2"><label className="block text-[10px] font-black uppercase tracking-widest text-indigo-800">{t("Authenticator or recovery code")}</label><input aria-label={t('Authenticator code')} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={30} required value={mfaCode} onChange={e=>setMfaCode(e.target.value.trim())} placeholder={t('6-digit code')} className="w-full rounded-lg border border-indigo-200 p-3 text-sm outline-none focus:border-indigo-600"/><p className="text-xs text-indigo-700">{t("Use the current six-digit code, or one unused recovery code.")}</p></div>}
<button type="submit" disabled={loading||(mfaPending&&!mfaCode)} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all text-sm flex items-center justify-center mt-2">{loading ? <Loader2 className="animate-spin" size={20}/> : t('Sign In')}</button>
                </div>
            )}
            </form>
            {activeTab === 'login' && <SSOLoginEntry/>}
        </div>
      </div>
    </div>
  );
};

// Show the actual backend capability; a saved IdP configuration alone is not
// a secure SAML login. Keep password/MFA available until the SP is operational.
const SSOLoginEntry=()=>{
  const [state,setState]=useState({enabled:false,loading:true});
  useEffect(()=>{
    let active=true;
    fetch('/api/auth/saml/status',{credentials:'same-origin'})
      .then(async response=>{if(!response.ok)throw Error('Unavailable');return response.json()})
      .then(data=>{if(active)setState({enabled:data.enabled===true,loading:false})})
      .catch(()=>{if(active)setState({enabled:false,loading:false})});
    return()=>{active=false};
  },[]);
  return <div className="mt-4 border-t border-slate-100 pt-3">
    <button type="button" disabled={!state.enabled}
      onClick={()=>{if(state.enabled)window.location.assign('/api/auth/saml/start')}}
      className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white py-3.5 text-sm font-bold text-slate-700 disabled:cursor-not-allowed disabled:text-slate-400">
      <GlobeIcon size={18} className="text-indigo-600"/> Sign in with SAML SSO
    </button>
    {!state.enabled&&<p className="mt-2 text-center text-xs text-slate-500" role="status">
      {state.loading?'Checking organization SSO…':'Organization SSO is not active. Sign in with your password and MFA.'}
    </p>}
  </div>;
};

// --- MEETING DETAILS MODAL ---
const MeetingDetailsModal = ({ onClose, onSave }) => {
    const [title, setTitle] = useState('');
    const [onlineMeeting, setOnlineMeeting] = useState(true);

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[300] flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-5xl h-[90vh] rounded-xl shadow-2xl flex flex-col overflow-hidden">
                {/* Header */}
                <div className="flex justify-between items-center px-6 py-4 border-b border-slate-200 bg-white">
                    <div className="flex items-center gap-6">
                        <h2 className="text-lg font-black text-slate-800 tracking-tight"><T>New meeting</T></h2>
                        <div className="flex gap-6 text-sm font-bold text-slate-500">
                            <button className="text-indigo-600 border-b-2 border-indigo-600 pb-4 -mb-4.5 px-2">Details</button>
                            <button className="hover:text-slate-700 pb-4 -mb-4.5 px-2 transition-colors">Scheduling Assistant</button>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"><T>Close</T></button>
                        <button onClick={onSave} className="px-6 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"><T>Save</T></button>
                    </div>
                </div>

                <div className="flex-1 flex overflow-hidden">
                    {/* Main Form */}
                    <div className="flex-1 overflow-y-auto p-8 space-y-8">
                        {/* Title */}
                        <div className="flex items-center gap-4">
                            <Type size={18} className="text-slate-400 shrink-0"/>
                            <input 
                                className="w-full bg-transparent border-b border-slate-200 py-2 text-xl font-bold text-slate-800 placeholder:text-slate-400 outline-none focus:border-indigo-600 transition-colors"
                                placeholder="Add title"
                                value={title}
                                autoFocus
                                onChange={e => setTitle(e.target.value)}
                            />
                        </div>

                        {/* Attendees */}
                        <div className="flex items-center gap-4">
                            <UserPlusIcon size={18} className="text-slate-400 shrink-0"/>
                            <div className="flex-1 border-b border-slate-200 py-2 flex justify-between items-center">
                                <input 
                                    className="bg-transparent outline-none text-sm font-medium text-slate-700 placeholder:text-slate-400 w-full"
                                    placeholder="Add required attendees"
                                />
                                <span className="text-xs text-slate-400 font-bold cursor-pointer hover:text-indigo-600">+ Optional</span>
                            </div>
                        </div>

                        {/* Date Time Row */}
                        <div className="flex items-center gap-4">
                            <Clock size={18} className="text-slate-400 shrink-0"/>
                            <div className="flex items-center gap-3 flex-1 flex-wrap">
                                <input type="date" className="bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500" defaultValue="2026-01-27" />
                                <input type="time" className="bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500" defaultValue="10:00" />
                                <ArrowRight size={14} className="text-slate-400"/>
                                <input type="date" className="bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500" defaultValue="2026-01-27" />
                                <input type="time" className="bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500" defaultValue="10:30" />
                                <span className="text-xs text-slate-500 font-medium ml-2">30m</span>
                                <div className="flex items-center gap-2 ml-auto">
                                    <div className="w-8 h-4 bg-slate-200 rounded-full relative cursor-pointer"><div className="absolute left-0.5 top-0.5 w-3 h-3 bg-white rounded-full"></div></div>
                                    <span className="text-xs text-slate-600 font-medium">All day</span>
                                </div>
                            </div>
                        </div>

                        {/* Repeat */}
                        <div className="flex items-center gap-4">
                            <Repeat size={18} className="text-slate-400 shrink-0"/>
                            <div className="flex-1 border-b border-slate-200 py-2">
                                <select className="bg-transparent outline-none text-sm font-medium text-slate-700 w-full cursor-pointer appearance-none">
                                    <option>Does not repeat</option>
                                    <option>Daily</option>
                                    <option>Weekly</option>
                                </select>
                            </div>
                        </div>

                        {/* Channel */}
                        <div className="flex items-center gap-4">
                            <Layout size={18} className="text-slate-400 shrink-0"/>
                            <div className="flex-1 border-b border-slate-200 py-2">
                                <input 
                                    className="w-full bg-transparent outline-none text-sm font-medium text-slate-700 placeholder:text-slate-400"
                                    placeholder="Add channel"
                                />
                            </div>
                        </div>

                        {/* Location */}
                        <div className="flex items-center gap-4">
                            <MapPin size={18} className="text-slate-400 shrink-0"/>
                            <div className="flex-1 border-b border-slate-200 py-2 flex justify-between items-center">
                                <input 
                                    className="bg-transparent outline-none text-sm font-medium text-slate-700 placeholder:text-slate-400 w-full"
                                    placeholder="Add location"
                                />
                                <div className="flex items-center gap-3">
                                    <span className="text-xs text-slate-600 font-medium">Online meeting</span>
                                    <div 
                                        className={`w-9 h-5 rounded-full relative cursor-pointer transition-colors ${onlineMeeting ? 'bg-indigo-600' : 'bg-slate-200'}`}
                                        onClick={() => setOnlineMeeting(!onlineMeeting)}
                                    >
                                        <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${onlineMeeting ? 'left-4.5' : 'left-0.5'}`}></div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Description */}
                        <div className="flex gap-4 pt-2 h-full">
                            <AlignLeft size={18} className="text-slate-400 shrink-0 mt-2"/>
                            <div className="flex-1 border border-slate-200 rounded-xl overflow-hidden min-h-[200px] flex flex-col bg-slate-50/30">
                                <div className="bg-slate-50 border-b border-slate-200 p-2 flex items-center gap-1">
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><Bold size={14}/></button>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><Italic size={14}/></button>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><Underline size={14}/></button>
                                    <div className="w-px h-4 bg-slate-300 mx-2"></div>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><List size={14}/></button>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><LinkIcon size={14}/></button>
                                    <div className="w-px h-4 bg-slate-300 mx-2"></div>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><CornerUpLeft size={14}/></button>
                                    <button className="p-1.5 hover:bg-slate-200 rounded text-slate-600"><CornerUpRight size={14}/></button>
                                </div>
                                <textarea 
                                    className="flex-1 p-4 outline-none text-sm text-slate-700 resize-none bg-transparent"
                                    placeholder="Type details for this new meeting"
                                />
                            </div>
                        </div>

                         <div className="flex items-center gap-4">
                             <List size={18} className="text-slate-400 shrink-0"/>
                             <button className="text-sm font-medium text-slate-500 hover:text-indigo-600">Add an agenda</button>
                         </div>
                    </div>

                    {/* Sidebar Options */}
                    <div className="w-80 border-l border-slate-200 p-6 bg-slate-50 flex flex-col gap-6">
                        <div>
                            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-widest mb-4">Options</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-2 flex items-center gap-1">
                                        Who can bypass the lobby? <AlertCircle size={10}/>
                                    </label>
                                    <select className="w-full bg-white border border-slate-200 rounded-lg py-2.5 px-3 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 shadow-sm">
                                        <option>People in my org and guests</option>
                                        <option>Everyone</option>
                                        <option>People in my org</option>
                                        <option>Only me</option>
                                    </select>
                                </div>
                                 <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
                                     <p className="text-[10px] text-slate-500 leading-relaxed">
                                         People who can bypass the lobby will get into the meeting directly. Everyone else will wait in the lobby until admitted.
                                     </p>
                                 </div>
                            </div>
                        </div>
                        <div className="mt-auto border-t border-slate-200 pt-6">
                             <div className="flex items-center gap-3 text-sm font-bold text-slate-600 hover:text-indigo-600 cursor-pointer transition-colors">
                                 <Settings size={16}/> Response options
                             </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- SCHEDULE PANEL ---
const SchedulePanel = ({ startMeeting,initialDraft,onConsumeDraft }) => {
    const {t:ct,locale}=useLocale();
    const [meetings, setMeetings] = useState([]);
    const [calendarError, setCalendarError] = useState("");
    useEffect(() => { let live=true; getCalendarEvents().then(data=>{if(live)setMeetings(data.events);}).catch(e=>{if(live)setCalendarError(e.message);}); return ()=>{live=false;}; }, []);
    const [showModal, setShowModal] = useState(!!initialDraft);
    const [showNewMenu, setShowNewMenu] = useState(false); 
    const eventTypes=[['work','Event'],['channel','Channel meeting'],['webinar','Webinar'],['townhall','Town hall'],['appointment','Virtual appointment'],['live','Live Event']];
    const [newMeeting, setNewMeeting] = useState(()=>initialDraft?.event||{ title: '', date: '', time: '', duration: 60 });
    useEffect(()=>{if(initialDraft)onConsumeDraft?.();},[initialDraft,onConsumeDraft]);
    const [editingEvent, setEditingEvent] = useState(null);
    const [attendeeText,setAttendeeText]=useState(initialDraft?.attendeeText||'');
    const [calendarBusy, setCalendarBusy] = useState(false);
    const [inviteNotice,setInviteNotice]=useState('');
    const [invitations,setInvitations]=useState([]);
    const [responses,setResponses]=useState([]);
    const [rsvpBusy,setRsvpBusy]=useState(false);
    const rsvpRequest=async(path='',status)=>{
        const res=await fetch('/api/calendar/rsvp'+path,{credentials:'same-origin',...(status?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})}:{})});
        const data=await res.json();if(!res.ok)throw Error(data.error||'RSVP unavailable');return data;
    };
    useEffect(()=>{let live=true;rsvpRequest().then(d=>{if(live)setInvitations(d.invitations||[])}).catch(e=>{if(live)setCalendarError(e.message)});return()=>{live=false}},[]);
    useEffect(()=>{let live=true;setResponses([]);if(editingEvent?.id)rsvpRequest('?id='+editingEvent.id).then(d=>{if(live)setResponses(d.responses||[])}).catch(e=>{if(live)setCalendarError(e.message)});return()=>{live=false}},[editingEvent]);
    const respondInvite=async(id,status)=>{if(rsvpBusy)return;setRsvpBusy(true);try{const d=await rsvpRequest('?id='+id,status);setInvitations(old=>old.map(v=>v.id===id?{...v,status:d.status}:v));}catch(e){setCalendarError(e.message)}finally{setRsvpBusy(false)}};

    const [viewDate, setViewDate] = useState(() => new Date()); 
    const [viewMode, setViewMode] = useState(()=>typeof window!=='undefined'&&window.matchMedia?.('(max-width: 639px)').matches?'day':'week'); 

    const startHour = 0;
    const endHour = 24; 
    const totalHours = endHour - startHour;
    const hourHeight = 80;
    const weekStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate());
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const visibleDates = Array.from({length: 7}, (_, i) => {
      const date = new Date(weekStart); date.setDate(weekStart.getDate() + i);
      return { day: date.toLocaleDateString(locale, {weekday:'short'}), date:date.getDate(), dateStr:`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`, index:i };
    }); 

    const openEvent = (event = null, type = 'work') => {
        setEditingEvent(event);
        setInviteNotice('');
        setAttendeeText((event?.attendees||[]).join(', '));
        setCalendarError("");
        setNewMeeting(event ? {title:event.title,date:event.date,time:event.time.slice(0,5),duration:event.duration,type:event.type||'work',createMeeting:!!event.link} : {title:"",date:localDateKey(viewDate),time:"09:00",duration:60,type,createMeeting:type!=="work"});
        setShowModal(true);
    };
    const handleSchedule = async (e) => {
        e.preventDefault();
        if(calendarBusy) return;
        setCalendarBusy(true);
        setInviteNotice('');
        setCalendarError("");
        try {
          const payload={...newMeeting,duration:Number(newMeeting.duration),attendees:attendeeText.split(/[,;\n]+/).map(v=>v.trim()).filter(Boolean)};
          const saved = editingEvent ? await updateCalendarEvent(editingEvent.id,payload) : await postCalendarEvent(payload);
          setMeetings(previous => editingEvent ? previous.map(event=>event.id===saved.event.id?saved.event:event) : [...previous, saved.event]);
          const [year,month,day] = saved.event.date.split("-").map(Number);
          setViewDate(new Date(year,month-1,day));
          setAttendeeText((saved.event.attendees||[]).join(', '));
          if(saved.event.link||saved.event.attendees?.length){setEditingEvent(saved.event);setNewMeeting({...payload,createMeeting:!!saved.event.link});}else setShowModal(false);
        } catch(err) {setCalendarError(err.message || "Could not save event");}
        finally{setCalendarBusy(false);}
    };
    const prepareInvitations=async(copyOnly=false)=>{
        try{
          const invite=calendarInvitation(editingEvent,window.location.origin);
          if(copyOnly){await navigator.clipboard.writeText(invite.subject+'\n\n'+invite.body);setInviteNotice('Invitation text copied.');}
          else if(invite.mailto.length>1800){setInviteNotice('Recipient list is too long for a mail link. Copy the invitation text and use your email client.');}
          else{window.location.href=invite.mailto;setInviteNotice('Review and send the invitation in your email client.');}
        }catch(err){setCalendarError(err.message||'Could not prepare invitation');}
    };
    const handleDeleteEvent=async()=>{
        if(!editingEvent||calendarBusy||!window.confirm(ct("Delete this calendar event?")))return;
        setCalendarBusy(true);setCalendarError("");
        try{
          await deleteCalendarEvent(editingEvent.id);
          setMeetings(previous=>previous.filter(event=>event.id!==editingEvent.id));
          setShowModal(false);
        }catch(err){setCalendarError(err.message||"Could not delete event");}
        finally{setCalendarBusy(false);}
    };
    


    const getEventStyle = ({event:m,start,end,column,columns}) => {
        const top = ((start - startHour * 60) / 60) * hourHeight;
        const height = ((end - start) / 60) * hourHeight;
        const laneWidth = 100 / columns;
        
        let colorClass = 'bg-indigo-50 border-indigo-200 text-indigo-700';
        if (m.type === 'work') colorClass = 'bg-blue-50 border-blue-200 text-blue-700';
        if (m.type === 'personal') colorClass = 'bg-emerald-50 border-emerald-200 text-emerald-700';
        if (m.type === 'external') colorClass = 'bg-amber-50 border-amber-200 text-amber-700';

        return { top: `${top}px`, height: `${height}px`, position: 'absolute', width: 'calc('+laneWidth+'% - 4px)', left: 'calc('+(column*laneWidth)+'% + 2px)', zIndex: 10, className: colorClass };
    };

    const localDateKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const moveCalendar = step => setViewDate(d => viewMode==='month'?new Date(d.getFullYear(),d.getMonth()+step,1):new Date(d.getFullYear(),d.getMonth(),d.getDate()+step*(viewMode==='day'?1:7)));
    const monthStart = new Date(viewDate.getFullYear(),viewDate.getMonth(),1);
    const monthOffset = (monthStart.getDay()+6)%7;
    const monthDays = Array.from({length:Math.ceil((monthOffset+new Date(viewDate.getFullYear(),viewDate.getMonth()+1,0).getDate())/7)*7},(_,i)=>new Date(viewDate.getFullYear(),viewDate.getMonth(),1-monthOffset+i));
    const getVisibleDays = () => {
        if (viewMode === 'day') {
            return [{day:viewDate.toLocaleDateString(locale,{weekday:'short'}),date:viewDate.getDate(),dateStr:localDateKey(viewDate)}];
        }
        return visibleDates;
    };
    
    const visibleDays = getVisibleDays();

    return (
        <div className="flex min-h-0 min-w-0 flex-col h-full bg-white text-slate-600">
             {calendarError && <div role="alert" className="p-3 bg-red-50 text-red-700 text-sm">{ct(calendarError)}</div>}
             {!!invitations.length&&<section className="border-b border-slate-100 p-4 max-h-56 overflow-auto"><h2 className="font-bold text-sm mb-2">Meeting invitations</h2>{invitations.map(v=><div key={v.id} className="flex flex-wrap items-center gap-2 p-2 border-b border-slate-100 text-xs"><strong>{v.title}</strong><span>{v.date} {v.time.slice(0,5)} · {v.status}</span>{['accepted','tentative','declined'].map(status=><button type="button" key={status} disabled={rsvpBusy} aria-pressed={v.status===status} className="rounded border border-slate-200 px-2 py-1" onClick={()=>respondInvite(v.id,status)}>{status}</button>)}{v.link&&<button type="button" onClick={()=>startMeeting(v.link.slice(1))} className="text-indigo-700 font-bold">Join</button>}</div>)}</section>}
             {/* Meeting Details Modal */}

             <div className="flex flex-wrap justify-between items-center gap-3 px-3 py-3 sm:px-8 sm:py-6 border-b border-slate-100 bg-white sticky top-0 z-20">
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:gap-6">
                    <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight uppercase"><T>Calendar</T></h1>
                    <div className="flex max-w-full min-w-0 items-center gap-1 sm:gap-2 bg-slate-50 p-1 rounded-xl border border-slate-200">
                        <button aria-label={ct("Previous calendar period")} onClick={() => moveCalendar(-1)} className="shrink-0 p-2 sm:p-1 hover:text-indigo-600 transition-colors"><ChevronLeft size={20}/></button>
                        <span className="min-w-0 text-center text-xs font-bold px-1 sm:px-4 break-words text-slate-700">{viewMode==='month'?viewDate.toLocaleDateString(locale,{month:'long',year:'numeric'}):viewMode==='day'?localDateKey(viewDate):`${visibleDates[0].dateStr} – ${visibleDates[6].dateStr}`}</span>
                        <button aria-label={ct("Next calendar period")} onClick={() => moveCalendar(1)} className="shrink-0 p-2 sm:p-1 hover:text-indigo-600 transition-colors"><ChevronRight size={20}/></button>
                    </div>
                </div>
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:gap-4">
                     <div className="flex bg-slate-50 p-1 rounded-xl border border-slate-200">
                         <button onClick={() => setViewMode('day')} className={`px-2.5 sm:px-4 py-2 sm:py-1.5 rounded-lg text-[10px] font-bold ${viewMode === 'day' ? 'bg-white text-indigo-600 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}><T>Day</T></button>
                         <button onClick={() => setViewMode('week')} className={`px-2.5 sm:px-4 py-2 sm:py-1.5 rounded-lg text-[10px] font-bold ${viewMode === 'week' ? 'bg-white text-indigo-600 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}><T>Week</T></button>
                         <button onClick={() => setViewMode('month')} className={`px-2.5 sm:px-4 py-2 sm:py-1.5 rounded-lg text-[10px] font-bold ${viewMode === 'month' ? 'bg-white text-indigo-600 shadow-sm border border-slate-100' : 'text-slate-500 hover:text-slate-700'}`}><T>Month</T></button>
                     </div>
                     <div className="relative ml-auto sm:ml-0">
                        <button 
                            onClick={() => setShowNewMenu(!showNewMenu)}
                            className="bg-indigo-600 text-white px-3 sm:px-5 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest shadow-lg hover:bg-indigo-700 transition-all flex items-center gap-2"
                        >
                            <Plus size={14}/> {ct("New")} <ChevronDown size={12}/>
                        </button>
                        
                        {/* New Event Dropdown Menu */}
                        {showNewMenu && (
                            <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-100 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="py-1">
                                    <button onClick={() => { openEvent(); setShowNewMenu(false); }} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Calendar size={14}/> {ct("Event")}
                                    </button>
                                    <button onClick={() => { openEvent(null,'channel'); setShowNewMenu(false); }} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Users size={14}/> {ct("Channel meeting")}
                                    </button>
                                    
                                    <div className="h-px bg-slate-100 my-1"></div>
                                    <div className="px-4 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">{ct("Organization templates")}</div>
                                    
                                    <button onClick={()=>{openEvent(null,'webinar');setShowNewMenu(false);}} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Tv size={14}/> {ct("Webinar")}
                                    </button>
                                    <button onClick={()=>{openEvent(null,'townhall');setShowNewMenu(false);}} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Megaphone size={14}/> {ct("Town hall")}
                                    </button>
                                    <button onClick={()=>{openEvent(null,'appointment');setShowNewMenu(false);}} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Monitor size={14}/> {ct("Virtual appointment")}
                                    </button>
                                    <button onClick={()=>{openEvent(null,'live');setShowNewMenu(false);}} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                                        <Radio size={14}/> {ct("Live Event")}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
             </div>
             {viewMode==='month'?<div className="flex-1 min-h-0 min-w-0 overflow-auto p-2 sm:p-3"><div className="grid min-w-[560px] grid-cols-7">{calendarWeekdays(locale).map(day=><div key={day} className="p-2 text-center text-xs font-bold">{day}</div>)}{monthDays.map(d=><div key={localDateKey(d)} className={`min-h-[100px] min-w-0 border border-slate-100 p-2 ${d.getMonth()!==viewDate.getMonth()?'bg-slate-50 text-slate-400':'bg-white'}`}><button type="button" className="font-bold" onClick={()=>{setViewDate(d);setViewMode('day')}}>{d.getDate()}</button>{meetings.filter(m=>m.date===localDateKey(d)).map(m=><button type="button" key={m.id} className="block w-full truncate rounded bg-indigo-50 p-1 text-left text-xs text-indigo-700" onClick={()=>openEvent(m)}>{m.time.slice(0,5)} {m.title}</button>)}</div>)}</div></div>:<div className="flex-1 min-h-0 min-w-0 overflow-auto relative flex bg-white">
                <div className="w-12 sm:w-16 border-r border-slate-100 bg-slate-50/50 pt-12 shrink-0 relative z-10">
                    {Array.from({ length: totalHours }).map((_, i) => (
                        <div key={i} className="h-[80px] text-[10px] font-bold text-slate-400 text-right pr-2 sm:pr-4 relative -top-2">{startHour + i}:00</div>
                    ))}
                </div>
                <div className="flex-1 flex min-w-max">
                    {visibleDays.map((dayItem) => {
                        const dateStr = dayItem.dateStr;
                        const dayEvents = layoutCalendarDay(meetings.filter(m => m.date === dateStr));
                        const now=new Date(); const isToday = dateStr === `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; 
                        
                        return (
                            <div key={dayItem.day} className="flex-1 min-w-[160px] border-r border-slate-100 relative bg-white">
                                <div className={`text-center py-4 border-b border-slate-100 sticky top-0 z-10 bg-white/95 backdrop-blur-sm ${isToday ? 'bg-indigo-50/30' : ''}`}>
                                    <div className={`text-[10px] font-bold uppercase tracking-widest mb-1 ${isToday ? 'text-indigo-600' : 'text-slate-400'}`}>{dayItem.day}</div>
                                    <div className={`text-xl font-black ${isToday ? 'text-indigo-600' : 'text-slate-800'}`}>{dayItem.date}</div>
                                </div>
                                <div className="relative" style={{ height: `${totalHours * hourHeight}px` }}>
                                    {Array.from({ length: totalHours }).map((_, i) => (
                                        <div key={i} className="absolute w-full border-t border-slate-50" style={{ top: `${i * hourHeight}px` }}></div>
                                    ))}
                                    {isToday && (
                                        <div className="absolute w-full border-t-2 border-red-500 z-20" style={{ top: `${(now.getHours() - startHour + now.getMinutes()/60) * hourHeight}px` }}>
                                            <div className="absolute -left-1 -top-1.5 w-3 h-3 bg-red-500 rounded-full"></div>
                                        </div>
                                    )}
                                    {dayEvents.map(placement => {
                                        const m = placement.event;
                                        const style = getEventStyle(placement);
                                        return (
                                            <button type="button" key={m.id} style={{ top: style.top, height: style.height, left: style.left, width: style.width, zIndex: style.zIndex }} title={m.time.slice(0,5)+' '+m.title} aria-label={m.time.slice(0,5)+' '+m.title} className={`absolute text-left rounded-xl border-l-4 px-1.5 py-1 shadow-sm cursor-pointer hover:shadow-md transition-all overflow-hidden ${style.className}`} onClick={() => openEvent(m)}>
                                                <div className="text-[11px] font-bold truncate">{m.title}</div>{m.type&&m.type!=="work"&&<div className="text-[9px] truncate">{ct(eventTypes.find(([key])=>key===m.type)?.[1]||m.type)}</div>}
                                                <div className="text-[9px] opacity-70 truncate flex items-center gap-1 mt-0.5"><Clock size={10}/> {m.time.slice(0,5)}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
             </div>
             }
             {showModal && <CalendarEventDialog busy={calendarBusy} onClose={()=>setShowModal(false)} title={ct((editingEvent?"Edit ":"New ")+(eventTypes.find(([key])=>key===newMeeting.type)?.[1]||"Event").toLowerCase())}>
                    <form onSubmit={handleSchedule} className="calendar-event-form flex min-h-0 flex-1 flex-col">
                        <div className="calendar-event-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7">
                            <div className="grid gap-5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                                <section className="min-w-0 space-y-4">
                                    <label className="calendar-event-field">{ct("Event")}<select value={newMeeting.type||"work"} onChange={e=>setNewMeeting({...newMeeting,type:e.target.value,createMeeting:!!editingEvent?.link||e.target.value!=="work"})}>{[...eventTypes,...(!eventTypes.some(([key])=>key===newMeeting.type)&&newMeeting.type?[[newMeeting.type,newMeeting.type]]:[])].map(([key,label])=><option key={key} value={key}>{ct(label)}</option>)}</select></label>
                                    <label className="calendar-event-field">{ct("Title")}<input data-calendar-title required maxLength={160} placeholder={ct("e.g. Weekly Sync")} value={newMeeting.title} onChange={e=>setNewMeeting({...newMeeting,title:e.target.value})}/></label>
                                    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                                        <label className="calendar-event-field">{ct("Date")}<input required type="date" value={newMeeting.date} onChange={e=>setNewMeeting({...newMeeting,date:e.target.value})}/></label>
                                        <label className="calendar-event-field">{ct("Time")}<input required type="time" value={newMeeting.time} onChange={e=>setNewMeeting({...newMeeting,time:e.target.value})}/></label>
                                    </div>
                                    <label className="calendar-event-field">{ct("Duration (minutes)")}<input required type="number" min="15" max="1440" value={newMeeting.duration} onChange={e=>setNewMeeting({...newMeeting,duration:e.target.value})}/></label>
                                    {newMeeting.type&&newMeeting.type!=="work"&&<p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">Scheduled links open ordinary meetings. Email delivery, registration and broadcasting are not configured.</p>}
                                </section>
                                <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Users size={17}/> {ct("Attendees")}</div>
                                    <label className="calendar-event-field">{ct("Attendee email addresses")}<textarea value={attendeeText} onChange={e=>setAttendeeText(e.target.value)} rows={3} maxLength={12000} placeholder="name@example.com"/></label>
                                    <p className="text-xs leading-relaxed text-slate-500">Separate addresses with commas, semicolons or new lines. Email invitations are not sent automatically.</p>
                                    <label className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm font-medium text-slate-700"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!newMeeting.createMeeting} disabled={!!editingEvent?.link||calendarBusy} onChange={e=>setNewMeeting({...newMeeting,createMeeting:e.target.checked})}/> {ct("Create meeting link")}</label>
                                </section>
                            </div>
                            <div className="mt-4 space-y-3">
                            {/^\/[0-9]{8}$/.test(editingEvent?.link||"")&&<div className="space-y-2 rounded-xl bg-slate-50 p-3"><a className="block break-all text-xs text-indigo-700 underline" href={editingEvent.link} target="_blank" rel="noopener noreferrer">{window.location.origin+editingEvent.link}</a><button type="button" className="text-xs font-bold text-indigo-700" onClick={()=>{navigator.clipboard.writeText(window.location.origin+editingEvent.link).catch(()=>setCalendarError("Could not copy meeting link"));}}>Copy meeting link</button><button type="button" className="ml-3 text-xs font-bold text-indigo-700" onClick={()=>startMeeting(editingEvent.link.slice(1))}>Start meeting</button></div>}
                            {!!editingEvent?.attendees?.length&&<div className="space-y-2 rounded-xl border border-slate-200 p-3"><p className="text-xs font-bold">Invitations · {editingEvent.attendees.length} saved attendees</p><p className="text-xs text-slate-500">Uses saved event details. Review and send through your email client. Attendees are placed in BCC; save changes first.</p><div className="flex flex-wrap gap-3"><button type="button" disabled={calendarBusy} onClick={()=>prepareInvitations(false)} className="text-xs font-bold text-indigo-700">Open email invitation</button><button type="button" disabled={calendarBusy} onClick={()=>prepareInvitations(true)} className="text-xs font-bold text-indigo-700">Copy invitation text</button></div>{inviteNotice&&<p role="status" className="text-xs text-slate-600">{inviteNotice}</p>}</div>}
                            {!!responses.length&&<section className="rounded-xl border border-slate-200 p-3 text-xs"><h3 className="font-bold mb-2">Attendee responses</h3>{responses.map(v=><div key={v.email} className="flex justify-between gap-2 py-1"><span className="break-all">{v.email}</span><span>{v.status}</span></div>)}</section>}

                            </div>
                        </div>
                        {calendarError&&<div role="alert" className="mx-5 mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{ct(calendarError)}</div>}
                        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4 sm:px-7">
                            {editingEvent&&<button disabled={calendarBusy} type="button" onClick={handleDeleteEvent} className="mr-auto rounded-lg px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50">{ct("Delete event")}</button>}
                            <button disabled={calendarBusy} type="button" onClick={()=>setShowModal(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">{ct("Cancel")}</button>
                            <button disabled={calendarBusy} type="submit" className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{ct(calendarBusy?"Saving…":editingEvent?"Save changes":"Create event")}</button>
                        </footer>
                    </form>
             </CalendarEventDialog>}
        </div>
    );
};

// --- PROFILE SETTINGS MODAL ---
const ProfileSettingsModal = ({ user, onClose, onUpdate, onSecurity }) => {
 const [form,setForm]=useState({name:user?.name||'',jobTitle:user?.jobTitle||'',birthday:user?.birthday||'',avatar:user?.avatar||''});
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const input='w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm focus:ring-2 focus:ring-indigo-400 outline-none';
 async function uploadPicture(event){
  const file=event.target.files?.[0];
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){setError('Choose a PNG, JPEG or WebP photo.');return}
  if(file.size>5*1024*1024){setError('Choose a photo smaller than 5 MB.');return}
  try{
   const blob=await createImageBitmap(file);
   const canvas=document.createElement('canvas');
   canvas.width=96;canvas.height=96;
   const ctx=canvas.getContext('2d');
   const edge=Math.min(blob.width,blob.height);
   ctx.drawImage(blob,(blob.width-edge)/2,(blob.height-edge)/2,edge,edge,0,0,96,96);
   blob.close();
   const avatar=canvas.toDataURL('image/jpeg',0.68);
   if(avatar.length>11000)throw Error('Picture is too large after resizing.');
   setForm(old=>({...old,avatar}));setError('');
  }catch(e){setError(e.message||'Could not process picture')}
 }
 async function save(e){
  e.preventDefault();setBusy(true);setError('');
  try{
   const response=await fetch('/api/account/profile',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Could not update profile');
   onUpdate(data.user);onClose();
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <div className="fixed inset-0 z-[300] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section role="dialog" aria-modal="true" aria-label="Edit your profile" className="flex w-full max-w-lg max-h-[min(90vh,760px)] flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl">
   <header className="flex shrink-0 items-center justify-between border-b border-slate-100 px-7 py-5"><h2 className="text-xl font-black text-slate-900"><T>My Profile</T></h2><button type="button" aria-label="Close profile" onClick={onClose} className="rounded-full p-2 hover:bg-slate-100"><X size={20}/></button></header>
   <form className="flex min-h-0 flex-col" onSubmit={save}>
    <div className="nexus-profile-scroll min-h-0 space-y-4 overflow-y-auto overscroll-contain px-7 py-6">
    <div className="flex flex-col items-center gap-3">
     <UserAvatar name={form.name} src={form.avatar} className="w-20 h-20"/>
     <label className="cursor-pointer text-sm font-semibold text-indigo-700">Change profile photo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadPicture}/></label>
     {form.avatar&&<button type="button" className="text-xs text-slate-500 underline" onClick={()=>setForm(v=>({...v,avatar:''}))}>Remove picture</button>}
    </div>
    <label className="block text-sm font-semibold text-slate-700">Display name<input required maxLength={120} minLength={2} className={input+' mt-2'} value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))}/></label>
    <label className="block text-sm font-semibold text-slate-700">Job title<input maxLength={120} className={input+' mt-2'} value={form.jobTitle} onChange={e=>setForm(v=>({...v,jobTitle:e.target.value}))}/></label>
    <label className="block text-sm font-semibold text-slate-700">Birthday (optional)<input type="date" className={input+' mt-2'} value={form.birthday} onChange={e=>setForm(v=>({...v,birthday:e.target.value}))}/></label>
    <label className="block text-sm font-semibold text-slate-700">Email address<input disabled className={input+' mt-2 opacity-70'} value={user?.email||''} readOnly/></label>
    <button type="button" onClick={()=>{onClose();onSecurity()}} className="flex items-center gap-2 text-indigo-700 font-semibold text-sm"><ShieldCheck size={17}/> Password and two-factor authentication</button>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
    <div className="flex shrink-0 justify-end gap-3 border-t border-slate-100 bg-white px-7 py-4"><button type="button" onClick={onClose} className="rounded-xl border px-5 py-3 text-sm font-bold"><T>Cancel</T></button><button disabled={busy||form.name.trim().length<2} className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?'Saving...':'Save changes'}</button></div>
   </form>
  </section>
 </div>;
};

// --- SETTINGS MODAL COMPONENT ---
const ChatSettingsModal = ({ onClose }) => {
    // ... existing ChatSettingsModal code ...
    const [activeTab, setActiveTab] = useState('display');

    const tabs = [
        { id: 'notifications', label: 'Notifications', icon: <Bell size={14}/> },
        { id: 'display', label: 'Display', icon: <Monitor size={14}/> },
        { id: 'sidebar', label: 'Sidebar', icon: <Layout size={14}/> },
        { id: 'advanced', label: 'Advanced', icon: <Cpu size={14}/> },
    ];

    const SettingRow = ({ label, sublabel, value, actionLabel = 'Edit' }) => (
        <div className="flex justify-between py-6 border-b border-white/5 hover:bg-white/5 px-4 rounded-lg transition-colors group">
            <div className="pr-8">
                <div className="text-sm font-bold text-slate-200 mb-1">{label}</div>
                <div className="text-[11px] text-slate-500 font-medium">{sublabel}</div>
                {value && <div className="mt-2 text-[11px] text-indigo-400 font-bold">{value}</div>}
            </div>
            <button className="text-[10px] font-bold text-slate-400 group-hover:text-indigo-400 flex items-center gap-1 h-fit py-1 px-3 rounded-md hover:bg-white/10 transition-all">
                <Edit2 size={10}/> {actionLabel}
            </button>
        </div>
    );

    return (
        <div className="absolute inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-200">
            <div className="w-full max-w-4xl h-[85vh] bg-[#1e1e1e] rounded-xl shadow-2xl flex overflow-hidden border border-white/10 font-sans text-slate-300">
                {/* Sidebar */}
                <div className="w-64 bg-[#252526] flex flex-col border-r border-black/20">
                    <div className="p-6 border-b border-black/20">
                        <h2 className="text-lg font-black text-white tracking-tight"><T>Settings</T></h2>
                    </div>
                    <div className="p-3 space-y-1 overflow-y-auto flex-1">
                        {tabs.map(t => (
                            <button 
                                key={t.id} 
                                onClick={() => setActiveTab(t.id)}
                                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold transition-all ${activeTab === t.id ? 'bg-[#37373d] text-white' : 'text-slate-400 hover:bg-[#2d2d30] hover:text-slate-200'}`}
                            >
                                {t.icon} {t.label}
                            </button>
                        ))}
                        <div className="pt-4 mt-4 border-t border-white/5 px-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">Plugin Preferences</div>
                        <button className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold text-slate-400 hover:bg-[#2d2d30] hover:text-slate-200">
                            <PhoneCall size={14}/> Calls
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 flex flex-col bg-[#1e1e1e]">
                    <div className="p-6 border-b border-black/20 flex justify-between items-center bg-[#1e1e1e]">
                        <h3 className="text-xl font-bold text-white capitalize">{activeTab} Settings</h3>
                        <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors"><X size={20} className="text-slate-400"/></button>
                    </div>
                    
                    <div className="flex-1 overflow-y-auto p-6 md:px-12">
                        {activeTab === 'display' && (
                            <div className="space-y-2 animate-in slide-in-from-right-4 duration-300 fade-in">
                                <div className="mb-8 p-6 bg-[#252526] rounded-xl border border-white/5">
                                    <div className="text-sm font-bold text-white mb-4">Theme</div>
                                    <div className="grid grid-cols-4 gap-4">
                                        {['Onyx', 'Quartz', 'Indigo', 'Ruby'].map(theme => (
                                            <div key={theme} className="cursor-pointer group">
                                                <div className={`h-16 rounded-lg mb-2 border-2 ${theme === 'Onyx' ? 'border-indigo-500 bg-[#1e1e1e]' : 'border-transparent bg-[#333]'}`}></div>
                                                <div className="text-[10px] font-bold text-center group-hover:text-white transition-colors">{theme}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <SettingRow label="Clock Display" sublabel="12-hour clock (example: 4:00 PM)" />
                                <SettingRow label="Teammate Name Display" sublabel="Show username" value="username_only" />
                                <SettingRow label="Show online availability on profile images" sublabel="On" value="Enabled" />
                                <SettingRow label="Timezone" sublabel="Automatic (Eastern Time US & Canada)" value="UTC-05:00" />
                            </div>
                        )}

                        {activeTab === 'notifications' && (
                            <div className="space-y-2 animate-in slide-in-from-right-4 duration-300 fade-in">
                                <SettingRow label="Desktop and mobile notifications" sublabel="Mentions, Direct Messages, and Group Messages" />
                                <SettingRow label="Desktop notification sounds" sublabel="Bing for messages, Calm for calls" />
                                <SettingRow label="Email notifications" sublabel="On" value="Immediate" />
                                <SettingRow label="Keywords that trigger notifications" sublabel='"@channel", "@here", "@all"' />
                                
                                <div className="mt-8 p-6 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex gap-4 items-start">
                                    <AlertTriangle className="text-indigo-400 shrink-0" size={20}/>
                                    <div>
                                        <div className="text-xs font-bold text-indigo-200 mb-1">Troubleshooting notifications</div>
                                        <p className="text-[10px] text-indigo-300/80 leading-relaxed">Not receiving notifications? Start by sending a test notification to check if your browser permissions are set correctly.</p>
                                        <button className="mt-3 px-4 py-2 bg-indigo-600 text-white rounded-lg text-[10px] font-bold uppercase tracking-wide hover:bg-indigo-500">Send Test Notification</button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'sidebar' && (
                            <div className="space-y-2 animate-in slide-in-from-right-4 duration-300 fade-in">
                                <SettingRow label="Group unread channels separately" sublabel="Off" />
                                <SettingRow label="Number of direct messages to show" sublabel="40" />
                                <SettingRow label="Sort channels by" sublabel="Most recent activity" />
                            </div>
                        )}

                        {activeTab === 'advanced' && (
                            <div className="space-y-2 animate-in slide-in-from-right-4 duration-300 fade-in">
                                <SettingRow label="Send Messages on CTRL+ENTER" sublabel="On only for code blocks starting with ```" />
                                <SettingRow label="Enable Post Formatting" sublabel="On" value="Markdown Enabled" />
                                <SettingRow label="Enable Join/Leave Messages" sublabel="On" />
                                <SettingRow label="Scroll position when viewing an unread channel" sublabel="Start me where I left off" />
                            </div>
                        )}
                    </div>
                    
                    <div className="p-6 border-t border-black/20 bg-[#252526] flex justify-end gap-3">
                        <button onClick={onClose} className="px-6 py-2.5 rounded-lg text-xs font-bold text-slate-300 hover:bg-white/10 transition-colors"><T>Cancel</T></button>
                        <button onClick={onClose} className="px-6 py-2.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-500 shadow-lg shadow-indigo-900/20 transition-colors"><T>Save Settings</T></button>
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- VIDEO ROOM (IMMERSIVE) ---
const VideoRoom = ({ roomId, user, onEnd }) => {
    // ... existing VideoRoom code ...
    // No simulated participants. Actual conferences use LiveKit's authenticated roster.
    const [participants, setParticipants] = useState([
        { id: 'local', name: user?.name || 'You', isLocal: true, stream: null }
    ]);
    const [localStream, setLocalStream] = useState(null);
    const [screenStream, setScreenStream] = useState(null);
    const [isMuted, setIsMuted] = useState(false);
    const [isCameraOff, setIsCameraOff] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [sidePanel, setSidePanel] = useState(null); 
    const [isRecording, setIsRecording] = useState(false);
    const [devices, setDevices] = useState({ audioInput: [], videoInput: [] });
    const [chatMsg, setChatMsg] = useState('');
    const [roomMessages, setRoomMessages] = useState([]);
    const [breakoutActive, setBreakoutActive] = useState(false);
    const [showBreakoutSetup, setShowBreakoutSetup] = useState(false);
    const [numRooms, setNumRooms] = useState(2);

    const startStream = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
            setLocalStream(stream);
            const dev = await getDevices(); 
            setDevices(dev);
            setIsCameraOff(false);
            setIsMuted(false);
        } catch (e) { console.error(e); }
    };

    useEffect(() => { 
        startStream(); 
        return () => {
            stopAllTracks();
        }; 
    }, []);

    const stopAllTracks = () => {
        if (localStream) localStream.getTracks().forEach(t => t.stop());
        if (screenStream) screenStream.getTracks().forEach(t => t.stop());
    }

    const toggleScreen = async () => {
        if (screenStream) { 
            screenStream.getTracks().forEach(t => t.stop()); 
            setScreenStream(null); 
        } else {
            try {
                const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
                setScreenStream(s);
                s.getVideoTracks()[0].onended = () => setScreenStream(null);
            } catch (e) {}
        }
    };

    const toggleMute = async () => {
        if (isMuted) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                // In a real app we'd merge tracks, here we just simulate state for simplicity as re-getting stream causes flicker
                setIsMuted(false);
            } catch(e) {}
        } else {
            setIsMuted(true);
            if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = false);
        }
    }

    const toggleCamera = async () => {
        if (isCameraOff) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true });
                setLocalStream(stream);
                setIsCameraOff(false);
            } catch(e) {}
        } else {
            setIsCameraOff(true);
            if (localStream) localStream.getVideoTracks().forEach(t => t.stop());
        }
    }

    const handleEndCall = () => {
        stopAllTracks();
        onEnd();
    }

    const handleShareLink = () => {
        navigator.clipboard.writeText(window.location.href);
        alert("Link copied!");
        setShowMenu(false);
    }
    
    const handleCreateBreakout = () => {
        setShowBreakoutSetup(false);
        setBreakoutActive(true);
        alert("Breakout rooms started");
    }

    const toggleBreakout = () => {
         if (breakoutActive) {
             setBreakoutActive(false);
             alert("Ending breakouts");
         } else {
             setShowBreakoutSetup(true);
             setShowMenu(false);
         }
    }

    const handleKickParticipant = (id) => {
        if (confirm("Remove this participant?")) {
            setParticipants(prev => prev.filter(p => p.id !== id));
        }
    };

    const sendRoomMessage = (e) => {
        e.preventDefault();
        if(!chatMsg.trim()) return;
        setRoomMessages([...roomMessages, { sender: user?.name || 'You', text: chatMsg, time: 'Now' }]);
        setChatMsg('');
    };

    return (
        <div className="fixed inset-0 bg-black z-[200] flex font-sans overflow-hidden">
            {/* Breakout Setup Modal */}
            {showBreakoutSetup && (
                <div className="absolute inset-0 z-[220] bg-black/80 flex items-center justify-center p-4">
                    <div className="bg-zinc-900 border border-white/10 w-full max-w-sm p-8 rounded-3xl text-white shadow-2xl animate-in zoom-in duration-200">
                        <h3 className="font-black text-xl mb-6 flex items-center gap-3"><Layers className="text-indigo-500"/> Breakout Rooms</h3>
                        <div className="space-y-6">
                            <div>
                                <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-2">Number of Rooms</label>
                                <div className="flex items-center gap-4">
                                    <button onClick={()=>setNumRooms(Math.max(1, numRooms-1))} className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center">-</button>
                                    <span className="font-black text-xl w-8 text-center">{numRooms}</span>
                                    <button onClick={()=>setNumRooms(Math.min(10, numRooms+1))} className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center">+</button>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <button onClick={() => setShowBreakoutSetup(false)} className="py-3 rounded-xl font-bold text-xs bg-white/5 hover:bg-white/10 transition-colors"><T>Cancel</T></button>
                                <button onClick={handleCreateBreakout} className="py-3 rounded-xl font-bold text-xs bg-indigo-600 hover:bg-indigo-500 transition-colors">Create Rooms</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Settings Modal */}
            {showSettings && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 bg-zinc-900 border border-white/10 p-8 rounded-[2rem] shadow-2xl z-[250] text-white backdrop-blur-xl">
                    <div className="flex justify-between items-center mb-6 font-black text-[10px] uppercase tracking-widest"><span>Hardware</span><X className="cursor-pointer hover:text-red-400" size={16} onClick={()=>setShowSettings(false)}/></div>
                    <div className="space-y-4">
                        <div>
                            <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-2">Mic Input</label>
                            <select className="w-full bg-zinc-800 p-3 rounded-xl text-[11px] outline-none border border-white/5">{devices.audioInput.map((d,i)=><option key={i}>{d.label || `Mic ${i+1}`}</option>)}</select>
                        </div>
                        <div>
                            <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-2">Camera Input</label>
                            <select className="w-full bg-zinc-800 p-3 rounded-xl text-[11px] outline-none border border-white/5">{devices.videoInput.map((d,i)=><option key={i}>{d.label || `Cam ${i+1}`}</option>)}</select>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Stage */}
            <div className="flex-1 relative flex flex-col transition-all duration-300">
                <div className="flex-1 relative bg-zinc-950 p-4 flex items-center justify-center">
                    {/* Grid Layout for Video Tiles */}
                    <div className={`grid gap-4 w-full h-full ${participants.length <= 1 ? 'grid-cols-1' : participants.length <= 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-2 md:grid-cols-2 lg:grid-cols-2'}`}>
                        {participants.map((p) => (
                            <div key={p.id} className="relative bg-zinc-900 rounded-3xl overflow-hidden border border-white/10 shadow-2xl flex items-center justify-center group">
                                {p.isLocal ? (
                                    <>
                                        {screenStream ? (
                                            <video ref={el => { if(el) el.srcObject = screenStream }} autoPlay playsInline className="w-full h-full object-contain" />
                                        ) : (
                                            <video ref={el => { if(el && localStream) el.srcObject = localStream }} autoPlay playsInline muted={true} className={`w-full h-full object-cover transform scale-x-[-1] ${isCameraOff ? 'hidden' : 'block'}`} />
                                        )}
                                        {isCameraOff && !screenStream && (
                                            <div className="absolute inset-0 flex items-center justify-center bg-zinc-800">
                                                <UserAvatar name={p.name} className="w-24 h-24 text-3xl"/>
                                            </div>
                                        )}
                                        <div className="absolute bottom-4 left-4 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-2">
                                            {p.name} (You) {isMuted && <MicOff size={12} className="text-red-400"/>}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {/* Mock Remote User Representation */}
                                        <div className="absolute inset-0 flex items-center justify-center bg-zinc-800">
                                            <div className="relative">
                                                <div className="absolute inset-0 bg-indigo-500 blur-2xl opacity-20 rounded-full animate-pulse"></div>
                                                <UserAvatar name={p.name} className="w-24 h-24 text-3xl relative z-10"/>
                                            </div>
                                        </div>
                                        <div className="absolute bottom-4 left-4 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-2">
                                            {p.name} <span className="opacity-50 text-[10px] uppercase tracking-wider">{p.role}</span>
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                    
                    {/* Floating Room ID Overlay */}
                     <div className="absolute top-6 left-6 flex gap-3 z-50">
                        <div className="bg-zinc-900/80 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 text-white flex items-center gap-3 shadow-lg">
                            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                            <span className="text-[10px] font-black uppercase tracking-widest opacity-80">{roomId}</span>
                        </div>
                    </div>
                </div>

                {/* Menu Dropdown - Moved out to avoid clipping */}
                {showMenu && (
                    <div className="absolute bottom-24 left-1/2 -translate-x-1/2 mb-4 w-56 bg-zinc-900 border border-white/10 rounded-2xl shadow-2xl py-2 text-white text-[10px] font-black uppercase tracking-widest overflow-hidden z-[210] animate-in slide-in-from-bottom-2 fade-in duration-200">
                        <button onClick={()=>alert("Control Request Sent")} className="w-full px-5 py-3 hover:bg-white/5 flex items-center gap-3 text-left"><Sliders size={14}/> Take Control</button>
                        <button onClick={handleShareLink} className="w-full px-5 py-3 hover:bg-white/5 flex items-center gap-3 text-left border-t border-white/5"><Share2 size={14}/> Share Link</button>
                        <button onClick={()=>{setShowSettings(true); setShowMenu(false)}} className="w-full px-5 py-3 hover:bg-white/5 flex items-center gap-3 text-left border-t border-white/5"><Settings size={14}/> Hardware Settings</button>
                        <button onClick={toggleBreakout} className="w-full px-5 py-3 hover:bg-white/5 flex items-center gap-3 text-left border-t border-white/5"><Layers size={14}/> {breakoutActive ? 'Close Breakouts' : 'Breakout Rooms'}</button>
                    </div>
                )}

                {/* Control Bar - Responsive */}
                <div className="absolute bottom-6 md:bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-2 md:gap-3 px-4 py-3 md:px-6 md:py-3 bg-zinc-900/90 backdrop-blur-2xl rounded-full border border-white/10 shadow-2xl z-50 max-w-[95vw] overflow-x-auto no-scrollbar">
                     <button onClick={toggleMute} className={`p-3 md:p-4 rounded-full transition-all shrink-0 ${isMuted ? 'bg-red-500' : 'bg-white/5 hover:bg-white/10'} text-white`}>{isMuted ? <MicOff size={18}/> : <Mic size={18}/>}</button>
                     <button onClick={toggleCamera} className={`p-3 md:p-4 rounded-full transition-all shrink-0 ${isCameraOff ? 'bg-red-500' : 'bg-white/5 hover:bg-white/10'} text-white`}>{isCameraOff ? <CameraOff size={18}/> : <Camera size={18}/>}</button>
                     <button onClick={toggleScreen} className={`p-3 md:p-4 rounded-full transition-all shrink-0 ${screenStream ? 'bg-indigo-500' : 'bg-white/5 hover:bg-white/10'} text-white`}><MonitorUp size={18}/></button>
                     <button onClick={() => setIsRecording(!isRecording)} className={`hidden md:block p-3 md:p-4 rounded-full transition-all shrink-0 ${isRecording ? 'bg-red-500' : 'bg-white/5 hover:bg-white/10'} text-white`}>{isRecording ? <Stop size={18}/> : <Disc size={18}/>}</button>
                     
                     <div className="w-px h-8 bg-white/10 mx-1 shrink-0"></div>
                     
                     <button onClick={() => setSidePanel(sidePanel === 'chat' ? null : 'chat')} className={`p-3 md:p-4 rounded-full transition-all shrink-0 ${sidePanel === 'chat' ? 'bg-indigo-600' : 'bg-white/5 hover:bg-white/10'} text-white relative`}>
                         <MessageSquare size={18}/>
                         {roomMessages.length > 0 && sidePanel !== 'chat' && <div className="absolute top-3 right-3 w-2 h-2 bg-red-500 rounded-full"></div>}
                     </button>
                     <button onClick={() => setSidePanel(sidePanel === 'participants' ? null : 'participants')} className={`hidden md:block p-3 md:p-4 rounded-full transition-all shrink-0 ${sidePanel === 'participants' ? 'bg-indigo-600' : 'bg-white/5 hover:bg-white/10'} text-white`}><Users size={18}/></button>
                     
                     <div className="relative shrink-0">
                        <button onClick={() => setShowMenu(!showMenu)} className={`p-3 md:p-4 rounded-full bg-white/5 text-white hover:bg-white/10 ${showMenu ? 'bg-indigo-600' : ''}`}><MoreVertical size={18}/></button>
                     </div>
                     <button onClick={handleEndCall} className="bg-red-600 text-white px-5 py-3 md:px-6 md:py-4 rounded-full font-black text-[10px] uppercase tracking-widest hover:bg-red-700 ml-2 shrink-0">End</button>
                </div>
            </div>

            {/* Side Panel */}
            {sidePanel && (
                <div className="w-full md:w-80 absolute inset-0 md:static md:inset-auto bg-zinc-900 border-l border-white/10 flex flex-col z-[100] animate-in slide-in-from-right duration-300">
                    <div className="p-6 border-b border-white/10 flex justify-between items-center text-white">
                        <span className="font-black uppercase tracking-widest text-xs">{sidePanel === 'chat' ? 'Room Chat' : 'Participants (4)'}</span>
                        <X size={16} className="cursor-pointer hover:text-indigo-400" onClick={() => setSidePanel(null)}/>
                    </div>
                    
                    {sidePanel === 'chat' && (
                        <>
                            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                                <div className="text-center text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-4">Session Started</div>
                                {roomMessages.map((m, i) => (
                                    <div key={i} className="flex flex-col gap-1">
                                        <div className="flex justify-between items-end"><span className="text-[10px] font-bold text-zinc-400">{m.sender}</span><span className="text-[9px] text-zinc-600">{m.time}</span></div>
                                        <div className="bg-white/10 p-3 rounded-xl rounded-tl-none text-xs text-zinc-200">{m.text}</div>
                                    </div>
                                ))}
                            </div>
                            <form onSubmit={sendRoomMessage} className="p-4 border-t border-white/10">
                                <div className="bg-zinc-800 rounded-xl flex items-center px-3 border border-white/5">
                                    <input value={chatMsg} onChange={e=>setChatMsg(e.target.value)} className="bg-transparent border-none outline-none flex-1 py-3 text-xs text-white placeholder:text-zinc-600" placeholder="Type..." />
                                    <button type="submit" className="text-indigo-400"><Send size={14}/></button>
                                </div>
                            </form>
                        </>
                    )}
                    
                    {sidePanel === 'participants' && (
                        <div className="p-4 space-y-2">
                           {participants.map((u, i) => (
                               <div key={i} className="flex items-center justify-between p-3 hover:bg-white/5 rounded-xl group">
                                   <div className="flex items-center gap-3">
                                       <UserAvatar name={u.name} className="w-8 h-8 text-[10px]"/>
                                       <div>
                                           <div className="text-xs font-bold text-zinc-200">{u.name}</div>
                                           <div className="text-[9px] text-zinc-500 uppercase tracking-wider">{u.isLocal ? 'Host' : 'Attendee'}</div>
                                       </div>
                                   </div>
                                   {/* Kick Button for Host */}
                                   {!u.isLocal && !user?.isGuest && (
                                       <button 
                                           onClick={() => handleKickParticipant(u.id)}
                                           className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-500 transition-opacity p-2 rounded-lg hover:bg-white/5"
                                           title="Remove Participant"
                                       >
                                           <UserMinus size={14} />
                                       </button>
                                   )}
                               </div>
                           ))}
                       </div>
                    )}
                </div>
            )}
        </div>
    );
};

// --- ADMIN CONTROL ---
const Messenger = ({ onSchedule, users, currentUser, onThreadChange, unreadByPeer={}, refreshUnread, unreadByGroup={}, refreshGroupUnread }) => {
    // ... existing Messenger code ...
    // Note: Re-pasting the Messenger component to ensure it's not lost if user copies this block
    const [selectedChat, setSelectedChat] = useState(null);
    const [mobileQuery,setMobileQuery]=useState('');
    const [mobileFilter,setMobileFilter]=useState('all');
    const [threadQuery,setThreadQuery]=useState('');
    const [showSearch,setShowSearch]=useState(false);
    const searchingRef=useRef(false),searchScroll=useRef(null);
    searchingRef.current=showSearch;
    const messageScroll=useRef(null);
    const followLatest=useRef(true);
    const forcePeer=useRef(null);
    const [newMessages,setNewMessages]=useState(false);
    const peerId=selectedChat?.id;
    const peer=chatCallRecipient(selectedChat,users,currentUser?.id);
    useEffect(()=>{onThreadChange?.(Boolean(peerId));return ()=>onThreadChange?.(false)},[peerId,onThreadChange]);
    useEffect(()=>{followLatest.current=true;setNewMessages(false);setThreadQuery('');setShowSearch(false);searchScroll.current=null;searchingRef.current=false;setShowChatMenu(false);setShowPeopleMenu(false)},[peerId]);
    const scrollLatest=()=>{const el=messageScroll.current;if(el)el.scrollTop=el.scrollHeight;followLatest.current=true;setNewMessages(false)};

    function closeThreadSearch(){searchingRef.current=false;setShowSearch(false);setThreadQuery('');}
    function toggleThreadSearch(){
      if(showSearch){closeThreadSearch();return;}
      searchScroll.current=messageScroll.current?.scrollTop??0;
      searchingRef.current=true;setShowSearch(true);
    }
    useEffect(()=>{
      if(showSearch||searchScroll.current===null)return;
      if(followLatest.current)scrollLatest();
      else if(messageScroll.current)messageScroll.current.scrollTop=searchScroll.current;
      searchScroll.current=null;
    },[showSearch]);
    const [messages, setMessages] = useState({});
    const loadedMessages=messages[peerId]||[];
    const visibleMessages=filterDirectChatMessages(loadedMessages,showSearch?threadQuery:'');
    const lastMessageId=messages[peerId]?.at(-1)?.id;
    useEffect(()=>{
      if(!peerId)return;
      if(searchingRef.current){setNewMessages(true);return;}
      if(followLatest.current||forcePeer.current===peerId){scrollLatest();forcePeer.current=null}
      else setNewMessages(true);
    },[peerId,lastMessageId]);
    useEffect(()=>{
      const viewport=window.visualViewport;
      const resize=()=>{if(!searchingRef.current&&followLatest.current)scrollLatest()};
      viewport?.addEventListener('resize',resize);
      return ()=>viewport?.removeEventListener('resize',resize);
    },[]);
    const [chatError, setChatError] = useState("");
    const attachmentInputRef=useRef(null);
    const [uploadingAttachment,setUploadingAttachment]=useState(false);
    const [uploadProgress,setUploadProgress]=useState(null);
    const [pendingUpload,setPendingUpload]=useState(null);
    const [cancelingUpload,setCancelingUpload]=useState(false);
    const uploadController=useRef(null);
    const uploadSession=useRef(null);
    const uploadLock=useRef(false);
    useEffect(()=>()=>{uploadController.current?.abort();},[]);
    const pauseAttachment=()=>uploadController.current?.abort();
    const discardAttachment=async()=>{
      if(!pendingUpload||uploadLock.current||cancelingUpload)return;
      setCancelingUpload(true);
      try{await pendingUpload.cancel();setPendingUpload(null);setChatError('');}
      catch(error){setChatError(error.message||'Unable to discard saved transfer');}
      finally{setCancelingUpload(false);}
    };
    const [prefs,setPrefs] = useState(()=>readChatPreferences(currentUser?.id||0));
    const [recentMap,setRecentMap] = useState({});
    const lastSeenRef=useRef({});
    const markedRead=useRef({});
    const formatMessageTime=createdAt=>new Date(createdAt).toLocaleTimeString([],{
      hour:'2-digit',minute:'2-digit',hour12:!prefs.clock24,
      ...(prefs.timezone==='UTC'?{timeZone:'UTC'}:{})
    });
    useEffect(()=>{
      let active=true;
      async function refreshRecent(){
        try{const r=await fetch('/api/messages/recent',{credentials:'same-origin'});
          if(!r.ok)return;const data=await r.json();
          if(active)setRecentMap(Object.fromEntries((data.recent||[]).map(v=>[v.peer,new Date(v.last).getTime()])));
        }catch{}
      }
      refreshRecent();const timer=setInterval(refreshRecent,15000);
      return ()=>{active=false;clearInterval(timer)};
    },[currentUser?.id]);
    useEffect(()=>{
      if(!selectedChat||selectedChat.members)return;
      const peer=Number(selectedChat.id);
      if(!Number.isInteger(peer))return;
      let active=true;
      async function poll(){
        try{
          const data=await getMessages(peer);
          if(!active)return;
          const list=data.messages||[];
          const newest=Math.max(0,...list.map(m=>Number(m.id)));
          const inboundThrough=Math.max(0,...list.filter(m=>Number(m.sender)!==Number(currentUser?.id)).map(m=>Number(m.id)));
          if(document.visibilityState==='visible'&&!searchingRef.current&&followLatest.current&&inboundThrough>(markedRead.current[peer]||0)){
            const read=await fetch('/api/messages/unread',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({peer,through:inboundThrough})}).catch(()=>null);
            if(!active)return;
            if(read?.ok){markedRead.current[peer]=Math.max(markedRead.current[peer]||0,inboundThrough);refreshUnread?.();}
          }
          const lastSeen=lastSeenRef.current[peer];
          if(lastSeen!==undefined&&newest>lastSeen){
            const inbound=list.find(m=>Number(m.id)>lastSeen&&Number(m.sender)!==Number(currentUser?.id));
            if(inbound&&prefs.desktopNotifications&&'Notification' in window&&Notification.permission==='granted'){
              new Notification(selectedChat.name||'New message',{body:String(inbound.text).slice(0,120)});
              if(prefs.notificationSound==='gentle')try{
                const context=new (window.AudioContext||window.webkitAudioContext)();
                const osc=context.createOscillator(),gain=context.createGain();
                osc.connect(gain);gain.connect(context.destination);
                gain.gain.value=0.04;osc.frequency.value=600;osc.start();osc.stop(context.currentTime+0.1);
                osc.onended=()=>context.close();
              }catch{}
            }
          }
          lastSeenRef.current[peer]=Math.max(lastSeen||0,newest);
          setMessages(previous=>({...previous,[peer]:list.map(m=>({
            id:m.id,text:m.text,sender:Number(m.sender)===Number(currentUser?.id)?'me':String(m.sender),
            timestamp:m.created_at,time:formatMessageTime(m.created_at),attachment:m.attachment||null,priority:m.priority||'normal',revision:m.revision||0
          }))}));
        }catch(e){if(active)setChatError(e.message);}
      }
      poll();const timer=setInterval(poll,8000);
      return ()=>{active=false;clearInterval(timer)};
    },[selectedChat?.id,currentUser?.id,prefs.clock24,prefs.timezone,prefs.desktopNotifications,prefs.notificationSound]);
    const [inputText, setInputText] = useState('');
    const [messagePriority,setMessagePriority]=useState('normal');
    const [editingMessage,setEditingMessage]=useState(null);
    const [editBusy,setEditBusy]=useState(false);
    useEffect(()=>{setMessagePriority('normal');setEditingMessage(null)},[selectedChat?.id]);
    const saveMessageEdit=async()=>{
      const edit=editingMessage;
      if(!edit||editBusy||!edit.text.trim())return;
      setEditBusy(true);setChatError('');
      try{
        const {message:m}=await editMessage(Number(edit.peer),{id:edit.id,text:edit.text.trim(),priority:edit.priority,revision:edit.revision});
        setMessages(previous=>({...previous,[edit.peer]:(previous[edit.peer]||[]).map(old=>old.id===m.id?{...old,text:m.text,priority:m.priority,revision:m.revision}:old)}));
        setEditingMessage(current=>current?.peer===edit.peer&&current?.id===edit.id?null:current);
      }catch(e){if(stickerPeer.current===edit.peer)setChatError(e.message||'Message edit failed');}
      finally{setEditBusy(false)}
    };
    const [emojiOpen,setEmojiOpen]=useState(false);
    const [stickerOpen,setStickerOpen]=useState(false);
    const [gifOpen,setGifOpen]=useState(false);
    const giphyConfig=useGiphyConfig('direct'),giphyLock=useRef(false);
    const [giphySending,setGiphySending]=useState(false);
    const stickerPeer=useRef(null);
    stickerPeer.current=selectedChat?.id;
    const [emojiQuery,setEmojiQuery]=useState('');
    const [emojiRecent,setEmojiRecent]=useState([]);
    const [emojiTone,setEmojiTone]=useState('');
    const emojiChoices=[['😀','smile happy'],['😂','laugh tears'],['😊','blush smile'],['😍','love heart eyes'],['😉','wink'],['😎','cool sunglasses'],['😢','sad cry'],['😡','angry'],['😮','surprise'],['🤔','thinking'],['❤️','heart love'],['👍','thumb up'],['👎','thumb down'],['👏','clap'],['🙌','celebrate'],['🙏','thanks pray'],['🎉','party'],['🔥','fire'],['✅','check'],['👋','wave'],['🤣','rolling laugh'],['🥰','affection'],['😭','crying'],['😅','sweat laugh'],['🤝','handshake'],['💯','hundred'],['🚀','rocket'],['💡','idea'],['👀','eyes'],['💜','purple heart'],['⭐','star'],['☕','coffee'],['🎂','birthday cake'],['🌎','earth'],['💻','computer'],['📅','calendar'],['📌','pin'],['⚠️','warning'],['❌','cross'],['💪','strong flex']];
    useEffect(()=>{setEmojiOpen(false);setEmojiQuery('');setStickerOpen(false);setGifOpen(false);},[selectedChat?.id]);
    useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem('novanexus.emoji.recent.'+currentUser?.id)||'[]');setEmojiRecent(Array.isArray(saved)?saved.filter(v=>typeof v==='string'&&v.length<=24).slice(0,12):[]);}catch{setEmojiRecent([])}},[currentUser?.id]);
    const insertEmoji=value=>{setInputText(previous=>previous+value);const next=[value,...emojiRecent.filter(v=>v!==value)].slice(0,12);setEmojiRecent(next);try{localStorage.setItem('novanexus.emoji.recent.'+currentUser?.id,JSON.stringify(next))}catch{}setEmojiOpen(false);};
    const [showGroupChats,setShowGroupChats]=useState(false);
    const groupUnreadCount=Object.values(unreadByGroup).reduce((total,count)=>total+Number(count||0),0);
    const openGroupChats=()=>{if(uploadLock.current||cancelingUpload||pendingUpload)return;setSelectedChat(null);setShowGroupChats(true);};
    const [favorites, setFavorites] = useState([]); 
    const [showChatSettings, setShowChatSettings] = useState(false);
    const [showChatMenu, setShowChatMenu] = useState(false); 
    const [showPeopleMenu, setShowPeopleMenu] = useState(false); 


    const [sectionState, setSectionState] = useState({
        favorites: true,
        teams: true,
        groups: true,
        dms: true
    });

    const toggleSection = (section) => {
        setSectionState(prev => ({ ...prev, [section]: !prev[section] }));
    };

    const sendMessage = async () => {
      if(!inputText.trim() || !selectedChat) return;
      if(selectedChat.members){setChatError("Group messaging is not yet available");return;}
      setChatError("");
      try {
        const result=await postMessage(Number(selectedChat.id),inputText.trim(),messagePriority);
        forcePeer.current=selectedChat.id;
        setMessages(previous=>({...previous,[selectedChat.id]:[...(previous[selectedChat.id]||[]),{id:result.message.id,text:result.message.text,sender:"me",timestamp:result.message.created_at,time:formatMessageTime(result.message.created_at),priority:result.message.priority,revision:result.message.revision}]}));
        lastSeenRef.current[Number(selectedChat.id)]=Math.max(lastSeenRef.current[Number(selectedChat.id)]||0,Number(result.message.id));
        setRecentMap(p=>({...p,[Number(selectedChat.id)]:Date.now()}));
        if(stickerPeer.current===selectedChat.id){setInputText("");setMessagePriority("normal");}
      } catch(e){setChatError(e.message||"Message not sent");}
    };
    
    const sendGiphy=async id=>{
      if(!selectedChat||selectedChat.members||giphyLock.current||uploadLock.current||cancelingUpload||!giphyConfig.key)return;
      const peer=selectedChat.id;
      giphyLock.current=true;setGiphySending(true);setChatError('');
      try{
        const result=await postMessage(Number(peer),gifReference(id)),m=result.message;
        if(!m?.id)throw Error('Server did not confirm GIF');
        setMessages(previous=>({...previous,[peer]:[...(previous[peer]||[]).filter(old=>old.id!==m.id),{id:m.id,text:m.text,sender:'me',timestamp:m.created_at,time:formatMessageTime(m.created_at)}]}));
        lastSeenRef.current[Number(peer)]=Math.max(lastSeenRef.current[Number(peer)]||0,Number(m.id));
        setRecentMap(p=>({...p,[Number(peer)]:Date.now()}));
        if(stickerPeer.current===peer)setGifOpen(false);
      }catch(e){if(stickerPeer.current===peer)setChatError(e.message||'Unable to send GIF');}
      finally{giphyLock.current=false;setGiphySending(false);}
    };
    const sendBuiltInGif=async id=>{
      if(!selectedChat||selectedChat.members||uploadLock.current||cancelingUpload)return;
      try{const file=makeChatGifFile(id);setGifOpen(false);await uploadAttachment(file);}
      catch(error){setChatError(error.message||'Unable to send GIF');}
    };
    const sendSticker=async id=>{
      if(!selectedChat||selectedChat.members||uploadLock.current||cancelingUpload)return;
      const peer=selectedChat.id;
      try{
        const file=await makeStickerFile(id);
        if(stickerPeer.current!==peer)return;
        setStickerOpen(false);
        await uploadAttachment(file);
      }catch(error){setChatError(error.message||'Unable to send sticker');}
    };
    const uploadAttachment=async file=>{
      if(!file||!selectedChat)return;
      if(selectedChat.members){setChatError('Group attachments are not enabled yet');return;}
      if(uploadLock.current||cancelingUpload)return;
      if(pendingUpload&&(pendingUpload.peer!==Number(selectedChat.id)||pendingUpload.name!==file.name)){setChatError('Resume or discard the previous large transfer first.');return;}
      if(file.size===0||file.size>maxResumableBytes){setChatError('Select a nonempty file up to 45 GB');return;}
      const peer=Number(selectedChat.id);
      const controller=new AbortController();
      uploadController.current=controller;uploadSession.current=null;uploadLock.current=true;
      setChatError('');setUploadingAttachment(true);setUploadProgress({uploaded:0,total:file.size});
      try{
        let m;
        if(file.size>10*1024*1024){
          const capability=await fetchTransferCapability(controller.signal);
          if(!capability.enabled)throw Error('Large transfers are disabled. Select a file up to 10 MB.');
          if(file.size>capability.maxBytes)throw Error('File exceeds the configured server transfer limit ('+Math.floor(capability.maxBytes/1000000)+' MB).');
          try{m=await uploadResumable(file,{userId:currentUser.id,peer,signal:controller.signal,onProgress:setUploadProgress,onSession:value=>{uploadSession.current=value;setPendingUpload({...value,peer,name:file.name})}});}
          catch(error){if(error.status===404&&!uploadSession.current)throw Error('Large transfers are not enabled on this server. Select a file up to 10 MB.');throw error;}
        }else{
          const form=new FormData();form.append('file',file,file.name);
          const res=await fetch('/api/messages/attachment?peer='+encodeURIComponent(peer),{method:'POST',credentials:'same-origin',body:form,signal:controller.signal});
          const payload=await res.json().catch(()=>({}));
          if(!res.ok)throw new Error(payload.error||('Upload failed (HTTP '+res.status+')'));
          m=payload.message;
        }
        if(!m?.id||!m?.attachment)throw new Error('The server did not confirm the attachment');
        if(file.size>10*1024*1024)setPendingUpload(previous=>previous?.id===uploadSession.current?.id?null:previous);
        forcePeer.current=selectedChat.id;
        setMessages(previous=>({...previous,[peer]:[...(previous[peer]||[]).filter(item=>String(item.id)!==String(m.id)),{
          id:m.id,text:m.text,sender:'me',attachment:m.attachment,timestamp:m.created_at,time:formatMessageTime(m.created_at)
        }]}));
        setRecentMap(p=>({...p,[Number(selectedChat.id)]:Date.now()}));
      }catch(error){setChatError(controller.signal.aborted?'Transfer paused. Select the same file in this conversation to retry.':error.message||'Upload failed');}
      finally{uploadLock.current=false;uploadController.current=null;uploadSession.current=null;setUploadingAttachment(false);setUploadProgress(null);if(attachmentInputRef.current)attachmentInputRef.current.value='';}
    };
    // Filter Lists
    const favUsers = users.filter(u => favorites.includes(u.id));
    const dmUsers=users.filter(u=>u.active!==false&&!favorites.includes(u.id)).sort((a,b)=>{
      if(prefs.sort==='recent'){const diff=(recentMap[b.id]||0)-(recentMap[a.id]||0);if(diff)return diff;}
      const aa=String(prefs.sort==='role'?a.role:(prefs.nameDisplay==='email'?a.email:a.name));
      const bb=String(prefs.sort==='role'?b.role:(prefs.nameDisplay==='email'?b.email:b.name));
      return aa.localeCompare(bb);
    }).slice(0,prefs.dmCount);

    const mobileUsers=users.filter(u=>u.active!==false&&Number(u.id)!==Number(currentUser?.id))
      .filter(u=>mobileFilter!=='favorites'||favorites.includes(u.id))
      .filter(u=>mobileFilter!=='recent'||recentMap[u.id])
      .filter(u=>[u.name,u.email].some(v=>String(v||'').toLowerCase().includes(mobileQuery.trim().toLowerCase())))
      .sort((a,b)=>(recentMap[b.id]||0)-(recentMap[a.id]||0)||String(a.name).localeCompare(String(b.name)));
    const renderSidebarItem = (item, isUser = true) => (
        <div key={item.id} className={`p-2 md:p-3 rounded-xl cursor-pointer flex items-center justify-center md:justify-start transition-all ${selectedChat?.id === item.id ? 'bg-indigo-50 text-indigo-600 shadow-sm' : 'hover:bg-slate-50'}`} onClick={() => setSelectedChat(item)}>
            <div className="relative shrink-0">
                {isUser ? (
                    <>
                    <UserAvatar name={item.name} src={item.avatar} className="w-10 h-10 text-[10px]" />
                    {prefs.showPresence&&<PresenceBadge status={item.status||'offline'} className="absolute bottom-0 right-0"/>}
                    </>
                ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-50 text-slate-500 flex items-center justify-center text-[10px] font-bold border border-slate-100 shrink-0">
                        {item.type === 'Team' ? <Shield size={14}/> : <Hash size={14}/>}
                    </div>
                )}
            </div>
            <div className="ml-3 hidden md:block overflow-hidden">
                <span className="text-[12px] font-bold block text-slate-800 truncate">{isUser&&unreadByPeer[item.id]>0&&<span className="mr-1 rounded-full bg-rose-600 px-1.5 text-[10px] text-white" aria-label={unreadByPeer[item.id]+" unread messages"}>{unreadByPeer[item.id]>99?"99+":unreadByPeer[item.id]}</span>}{isUser&&prefs.nameDisplay==='email'?item.email:item.name}</span>
                <span className="text-[10px] text-slate-400 font-medium truncate capitalize">{isUser ? `${item.status||'offline'} · ${item.role}` : `${item.members.length} members`}</span>
            </div>
        </div>
    );

    if(showGroupChats)return <div className="h-full min-h-0 flex flex-col bg-white"><div className="shrink-0 border-b border-slate-100 px-4 py-3"><button type="button" onClick={()=>setShowGroupChats(false)} className="flex items-center gap-2 text-indigo-600 font-semibold text-sm"><ArrowRight size={18} className="rotate-180"/>Back to direct chats</button></div><div className="flex-1 min-h-0 overflow-y-auto"><WorkspaceGroupHub user={currentUser} users={users} unreadByGroup={unreadByGroup} refreshUnread={refreshGroupUnread}/></div></div>;

    return (
        <div className="h-full flex flex-col relative bg-white">
            {showChatSettings && <ChatPreferences userId={currentUser?.id||0} initial={prefs} onSave={setPrefs} onClose={() => setShowChatSettings(false)} />}
            {chatError && <div role="alert" className="p-3 text-sm bg-red-50 text-red-700">{chatError}</div>}
            
            <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Sidebar */}
                <div className={`${selectedChat?'hidden':'flex'} md:flex w-full md:w-80 border-r border-slate-100 bg-white overflow-y-auto flex-col z-20`}>
                    <div className="md:hidden px-4 pt-4 pb-2 sticky top-0 bg-white z-10">
                        <div className="flex items-center justify-between mb-4"><h1 className="text-2xl font-bold">Chat</h1><div className="flex items-center gap-1"><button type="button" aria-label="Group chats" disabled={uploadingAttachment||cancelingUpload||!!pendingUpload} onClick={openGroupChats} className="p-2 text-indigo-600 disabled:opacity-50 flex items-center gap-1 text-sm font-semibold"><Users size={20}/>Groups{groupUnreadCount>0&&<span className="rounded-full bg-rose-600 text-white px-1 text-xs">{groupUnreadCount>99?'99+':groupUnreadCount}</span>}</button><button type="button" aria-label="Chat settings" onClick={()=>setShowChatSettings(true)} className="p-3 text-indigo-600"><Settings size={22}/></button></div></div>
                        <label className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2"><Search size={18}/><input aria-label="Search conversations" value={mobileQuery} onChange={e=>setMobileQuery(e.target.value)} placeholder="Search chats" className="min-w-0 flex-1 bg-transparent outline-none text-base"/></label>
                        <div className="flex gap-2 py-3">{['all','recent','favorites'].map(f=><button key={f} type="button" aria-pressed={mobileFilter===f} onClick={()=>setMobileFilter(f)} className={`rounded-full px-3 py-2 text-sm capitalize ${mobileFilter===f?'bg-indigo-600 text-white':'bg-slate-100 text-slate-700'}`}>{f}</button>)}</div>
                    </div>
                    <div className="md:hidden px-3 pb-4">
                        {mobileUsers.map(u=>{const last=messages[u.id]?.at(-1);return <div key={u.id} className="flex items-center border-b border-slate-100">
                            <button type="button" onClick={()=>setSelectedChat(u)} className="min-w-0 flex-1 flex items-center gap-3 py-3 text-left">
                                <span className="relative shrink-0"><UserAvatar name={u.name} src={u.avatar} className="w-12 h-12"/>{prefs.showPresence&&<PresenceBadge status={u.status||'offline'} className="absolute bottom-0 right-0"/>}</span>
                                <span className="min-w-0 flex-1"><span className="block font-semibold truncate">{u.name}</span><span className="block text-sm text-slate-500 truncate">{last?.attachment?.name||last?.text||u.status||'offline'}</span></span>
                                {unreadByPeer[u.id]>0&&<span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs text-white" aria-label={unreadByPeer[u.id]+" unread messages"}>{unreadByPeer[u.id]>99?"99+":unreadByPeer[u.id]}</span>}{recentMap[u.id]&&<span className="text-xs text-slate-500 shrink-0">{new Date(recentMap[u.id]).toLocaleDateString()}</span>}
                            </button>
                            <button type="button" aria-label={favorites.includes(u.id)?'Remove favorite':'Add favorite'} aria-pressed={favorites.includes(u.id)} onClick={()=>setFavorites(v=>v.includes(u.id)?v.filter(id=>id!==u.id):[...v,u.id])} className={`p-3 ${favorites.includes(u.id)?'text-indigo-600':'text-slate-400'}`}><Star size={18} fill={favorites.includes(u.id)?'currentColor':'none'}/></button>
                        </div>})}
                        {!mobileUsers.length&&<p className="p-4 text-sm text-slate-500">No matching conversations.</p>}
                    </div>
                    <div className="hidden md:block">
                    <div className="p-5 border-b border-slate-50 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-sm z-10">
                        <h1 className="text-lg font-black text-slate-800 tracking-tight flex items-center gap-2">
                            Chats 
                            <span className="text-[9px] bg-slate-100 px-2 py-0.5 rounded-full text-slate-400 font-bold uppercase tracking-wider hidden md:block">Secure</span>
                            <Settings size={14} className="text-slate-400 hover:text-indigo-600 cursor-pointer transition-colors" onClick={() => setShowChatSettings(true)}/>
                        </h1>
                        
                    </div>
                    
                    {/* Sidebar Sections */}
                    <div className="px-5 py-2 hidden md:flex justify-between items-center mt-2">
                        <button onClick={() => toggleSection('favorites')} className="font-bold text-[10px] text-slate-400 uppercase tracking-widest flex items-center gap-1 hover:text-slate-600 transition-colors outline-none">
                            <ChevronRight size={10} className={`transition-transform duration-200 ${sectionState.favorites ? 'rotate-90' : ''}`}/>
                            <span className="flex items-center gap-1"><Star size={10}/> Favorites</span>
                        </button>
                    </div>
                    {sectionState.favorites && (
                        <div className="px-3 space-y-1 mb-2 animate-in slide-in-from-top-2 duration-200">
                            {favUsers.map(u => renderSidebarItem(u, true))}
                        </div>
                    )}

                     <div className="px-5 py-3 border-t border-slate-50 mt-2">
                       <button type="button" disabled={uploadingAttachment||cancelingUpload||!!pendingUpload} onClick={openGroupChats} className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-slate-700 hover:text-indigo-600 disabled:opacity-50"><span className="flex items-center gap-2"><Users size={16}/>Group chats{groupUnreadCount>0&&<span className="rounded-full bg-rose-600 text-white px-1.5 text-xs">{groupUnreadCount>99?'99+':groupUnreadCount}</span>}</span><span className="flex items-center gap-1 text-indigo-600"><Plus size={16}/>New</span></button>
                     </div>

                    <div className="px-5 py-2 hidden md:flex justify-between items-center border-t border-slate-50 pt-4 mt-2">
                        <button onClick={() => toggleSection('dms')} className="font-bold text-[10px] text-slate-400 uppercase tracking-widest flex items-center gap-1 hover:text-slate-600 transition-colors outline-none">
                            <ChevronRight size={10} className={`transition-transform duration-200 ${sectionState.dms ? 'rotate-90' : ''}`}/>
                            <span>Direct Messages</span>
                        </button>
                        <button onClick={() => alert("Invite Link Generated")} className="text-[10px] font-bold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg transition-colors flex items-center gap-1">
                            <UserPlus size={12}/> Invite
                        </button>
                    </div>
                    {sectionState.dms && (
                        <div className="px-3 space-y-1 mb-4 animate-in slide-in-from-top-2 duration-200">
                            {dmUsers.map(u => renderSidebarItem(u, true))}
                        </div>
                    )}


                    </div>
                </div>
                
                {/* Chat Area */}
                <div className={`${selectedChat?'flex':'hidden'} md:flex flex-1 min-w-0 min-h-0 flex-col relative`} style={{backgroundColor:chatThemes[prefs.theme]||chatThemes.Quartz,backgroundImage:(chatBackgrounds[prefs.background]||chatBackgrounds.solid).backgroundImage,backgroundSize:(chatBackgrounds[prefs.background]||chatBackgrounds.solid).backgroundSize||"auto"}}>
                    {selectedChat ? (
                        <>
                             {/* Chat Header */}
                            <div className="min-h-16 shrink-0 px-2 sm:px-6 border-b border-slate-200/60 flex flex-wrap justify-between items-center bg-white shadow-sm z-10 relative">
                                <div className="flex items-center gap-2 md:gap-4 min-w-0">
                                    <button type="button" aria-label="Back to chats" onClick={()=>setSelectedChat(null)} className="md:hidden p-2 text-indigo-600 shrink-0"><ArrowRight size={22} className="rotate-180"/></button>
                                    <div className="md:hidden shrink-0"><UserAvatar name={selectedChat.name} src={selectedChat.avatar} className="w-8 h-8 text-[10px]"/></div>
                                    <div>
                                        <span className="font-black text-slate-800 text-sm block">{selectedChat.name}</span>
                                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
                                            {selectedChat.members ? `${selectedChat.members.length} Participants` : 'Private Conversation'}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {/* ... chat controls ... */}
                                    <button disabled={!!selectedChat.members} title="Call this member" onClick={() => window.dispatchEvent(new CustomEvent("novanexus:call",{detail:{recipientId:selectedChat.id,name:selectedChat.name,audioOnly:true}}))} className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"><Phone size={18}/></button>
                                    <button disabled={!!selectedChat.members} title="Video call this member" onClick={() => window.dispatchEvent(new CustomEvent("novanexus:call",{detail:{recipientId:selectedChat.id,name:selectedChat.name,audioOnly:false}}))} className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"><Video size={18}/></button>
                                    
                                    {/* People Menu Button */}
                                    <div className="relative">
                                        <button 
                                            onClick={() => setShowPeopleMenu(!showPeopleMenu)} 
                                            className={`p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all ${showPeopleMenu ? 'bg-indigo-50 text-indigo-600' : ''}`}
                                        >
                                            <UserPlusIcon size={18}/>
                                        </button>
                                        {/* ... People Menu Dropdown ... */}
                                         {showPeopleMenu && (
                                            <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-100 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                                                {/* ... people list content ... */}
                                                 <div className="px-4 py-3 border-b border-slate-50">
                                                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">People</h3>
                                                </div>
                                                <div className="py-2 max-h-48 overflow-y-auto">
                                                    <div className="px-4 py-2 hover:bg-slate-50 flex items-center gap-3">
                                                        <UserAvatar name="You" className="w-8 h-8 text-[10px]"/>
                                                        <div className="text-xs font-bold text-slate-700">You</div>
                                                    </div>
                                                    {peer&&<div className="px-4 py-2 flex items-center gap-3"><UserAvatar name={peer.name} src={peer.avatar} className="w-8 h-8 text-[10px]"/><div className="text-xs font-bold text-slate-700 break-words">{peer.name}</div></div>}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div className="w-px h-6 bg-slate-200 mx-1"></div>
                                    <button className={`p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all ${showSearch ? 'bg-indigo-50 text-indigo-600' : ''}`} type="button" aria-label="Search this chat" aria-expanded={showSearch} onClick={toggleThreadSearch}><Search size={18}/></button>
                                    
                                    <div className="relative">
                                        <button onClick={() => setShowChatMenu(!showChatMenu)} className={`p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all ${showChatMenu ? 'bg-indigo-50 text-indigo-600' : ''}`}><MoreVertical size={18}/></button>
                                        {/* ... Chat Menu Dropdown ... */}
                                         {showChatMenu && (
                                            <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-100 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                                                <div className="py-1">
                                                    <button type="button" disabled={!peer} onClick={() => { if(peer)onSchedule(peer); setShowChatMenu(false); }} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3"><Calendar size={14}/> Schedule meeting</button>
                                                    <button type="button" disabled={!peer} onClick={() => { if(peer)window.dispatchEvent(new CustomEvent('novanexus:call',{detail:{recipientId:peer.id,name:peer.name,audioOnly:false}}));setShowChatMenu(false); }} className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-3"><MonitorUp size={14}/> Start call to share screen</button>
                                                    {/* ... other items ... */}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                            
                            {showSearch&&<section aria-label="Search this chat" className="shrink-0 border-b border-slate-200 bg-white px-3 py-2 sm:px-6">
                                <div className="flex items-center gap-2"><Search size={17} className="shrink-0 text-slate-500"/><input autoFocus aria-label="Search loaded messages" placeholder="Search messages or files" value={threadQuery} onChange={e=>setThreadQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')closeThreadSearch()}} className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-base"/><button type="button" aria-label="Close chat search" onClick={closeThreadSearch} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18}/></button></div>
                                <p role="status" className="mt-1 text-xs text-slate-500">{normalizeDirectChatQuery(threadQuery)?visibleMessages.length+' matching loaded messages':loadedMessages.length+' loaded messages · Search loaded history'}</p>
                            </section>}
                            <div className="flex-1 flex overflow-hidden">
                                {/* Messages */}
                                <div ref={messageScroll} onScroll={e=>{if(searchingRef.current)return;const el=e.currentTarget;followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;if(followLatest.current)setNewMessages(false)}} className="flex-1 min-w-0 overflow-y-auto overscroll-contain p-3 sm:p-6 space-y-4">
                                    {showSearch&&normalizeDirectChatQuery(threadQuery)&&!visibleMessages.length&&<p className="py-8 text-center text-sm text-slate-500">No matching loaded messages.</p>}
                                    {visibleMessages.map((msg, idx) => (
                                        <div key={msg.id||idx} className={`flex ${msg.sender === 'me' ? 'justify-end' : 'justify-start'}`}>
                                            <div className={`group relative max-w-[85%] sm:max-w-[70%] break-words p-3 sm:p-4 rounded-2xl text-[12px] font-medium leading-relaxed shadow-sm ${msg.sender === 'me' ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-white border border-slate-100 text-slate-700 rounded-bl-none'}`}>
                                                {msg.sender !== 'me' && selectedChat.members && <div className="text-[10px] font-bold text-indigo-600 mb-1">{msg.sender}</div>}
                                                {msg.priority&&msg.priority!=='normal'&&<div className={'mb-1 inline-block rounded px-2 py-0.5 text-xs font-bold '+(msg.priority==='urgent'?'bg-rose-100 text-rose-800':'bg-amber-100 text-amber-900')}>{msg.priority==='urgent'?'Urgent':'Important'}</div>}
                                                {editingMessage?.peer===selectedChat.id&&editingMessage.id===msg.id?<div className="space-y-2">
                                                  <textarea aria-label="Edit message" maxLength={4000} value={editingMessage.text} disabled={editBusy} onChange={e=>setEditingMessage(v=>({...v,text:e.target.value}))} className="w-full min-w-0 rounded p-2 bg-white text-slate-900 text-base"/>
                                                  <select aria-label="Edit priority" value={editingMessage.priority} disabled={editBusy} onChange={e=>setEditingMessage(v=>({...v,priority:e.target.value}))} className="rounded p-1 text-slate-900 bg-white"><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select>
                                                  <div className="flex flex-wrap gap-2"><button type="button" disabled={editBusy||!editingMessage.text.trim()} onClick={saveMessageEdit} className="rounded bg-white text-indigo-700 px-2 py-1">Save</button><button type="button" disabled={editBusy} onClick={()=>setEditingMessage(null)} className="rounded border border-current px-2 py-1">Cancel</button></div>
                                                </div>:msg.attachment
                                                  ? <div className="space-y-2">
                                                      {msg.attachment.type?.startsWith('image/')&&<a href={msg.attachment.url} target="_blank" rel="noopener noreferrer"><img src={msg.attachment.url} alt={msg.attachment.name} loading="lazy" className="nexus-chat-media-preview"/></a>}
                                                      <ChatDocumentPreview key={msg.attachment.url} attachment={msg.attachment}/>
                                                      <a href={msg.attachment.url} download={msg.attachment.name} className={'block break-all underline underline-offset-2'+(msg.attachment.type?.startsWith('image/')?' nexus-chat-media-caption':'')}>{msg.attachment.name} · {Math.ceil(msg.attachment.size/1024)} KB</a>
                                                    </div>
                                                  : <GiphyMessage text={msg.text} config={giphyConfig}/>}
                                                {msg.sender==='me'&&!msg.attachment&&!parseGifReference(msg.text)&&!editingMessage&&<button type="button" className="mt-1 text-xs underline" onClick={()=>setEditingMessage({peer:selectedChat.id,id:msg.id,text:msg.text,priority:msg.priority||'normal',revision:msg.revision||0})}>Edit</button>}
                                                <div className={`mt-1.5 text-[9px] font-bold uppercase tracking-wider opacity-70 text-right ${msg.sender === 'me' ? 'text-indigo-200' : 'text-slate-400'}`}>{msg.revision>0?'Edited · ':''}{msg.time}</div>


                                            </div>
                                        </div>
                                    ))}
                                </div>

                            </div>
                            
                            {!showSearch&&newMessages&&<button type="button" onClick={scrollLatest} className="self-center bg-indigo-600 text-white rounded-full px-4 py-2 text-sm">New messages ↓</button>}
                            <div className="shrink-0 p-2 md:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white border-t border-slate-200/60">
                                {!uploadingAttachment&&pendingUpload&&<div className="mb-2 rounded-lg border border-indigo-100 bg-indigo-50 p-2 text-xs text-indigo-800"><div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-all">Saved transfer: {pendingUpload.name}</span><div className="flex gap-2"><button type="button" disabled={cancelingUpload||pendingUpload.peer!==Number(selectedChat.id)} onClick={()=>attachmentInputRef.current?.click()} className="rounded border border-indigo-200 px-2 py-1">Resume</button><button type="button" disabled={cancelingUpload} onClick={discardAttachment} className="rounded border border-rose-200 px-2 py-1 text-rose-700">{cancelingUpload?'Discarding…':'Discard'}</button></div></div></div>}
                                {uploadingAttachment&&<div className="mb-2 rounded-lg border border-indigo-100 bg-indigo-50 p-2 text-xs text-indigo-800"><div className="flex items-center justify-between gap-2"><span role="status">{uploadProgress?.total>10*1024*1024?'Uploading or verifying chunks… '+Math.floor(100*uploadProgress.uploaded/uploadProgress.total)+'%':'Uploading attachment…'}</span><button type="button" onClick={pauseAttachment} className="rounded border border-indigo-200 px-2 py-1">Pause</button></div>{uploadProgress?.total>10*1024*1024&&<progress aria-label="File transfer progress" max={uploadProgress.total} value={uploadProgress.uploaded} className="mt-2 w-full"/>}</div>}
                                {gifOpen&&<ChatGifPicker key={String(selectedChat.id)} disabled={uploadingAttachment||cancelingUpload||giphySending} config={giphyConfig} onGiphy={sendGiphy} onChoose={sendBuiltInGif} onClose={()=>setGifOpen(false)}/>}
                                {stickerOpen&&<section aria-label="Sticker picker" onKeyDown={e=>{if(e.key==='Escape')setStickerOpen(false)}} className="max-w-4xl mx-auto mb-2 rounded-xl border border-slate-200 bg-white p-2"><div className="flex items-center justify-between"><span className="text-xs font-semibold text-slate-700">Nexus stickers</span><button type="button" aria-label="Close stickers" onClick={()=>setStickerOpen(false)} className="p-2"><X size={16}/></button></div><div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{chatStickers.map(sticker=><button type="button" key={sticker.id} disabled={uploadingAttachment||cancelingUpload} onClick={()=>void sendSticker(sticker.id)} className="flex flex-col items-center rounded-xl p-2 disabled:opacity-40" style={{background:sticker.color,color:sticker.ink}} aria-label={'Send '+sticker.label+' sticker'}><span className="text-3xl">{sticker.glyph}</span><span className="text-xs font-bold">{sticker.label}</span></button>)}</div></section>}
                                {emojiOpen&&<section aria-label="Emoji picker" onKeyDown={e=>{if(e.key==='Escape')setEmojiOpen(false)}} className="max-w-4xl mx-auto mb-2 rounded-xl border border-slate-200 bg-white p-2">
                                    <div className="flex gap-2"><input aria-label="Search emojis" placeholder="Search emojis" value={emojiQuery} onChange={e=>setEmojiQuery(e.target.value)} className="min-w-0 flex-1 rounded border p-2 text-base"/><select aria-label="Emoji skin tone" className="max-w-28 rounded border p-1" value={emojiTone} onChange={e=>setEmojiTone(e.target.value)}>{['','🏻','🏼','🏽','🏾','🏿'].map((tone,i)=><option key={i} value={tone}>{tone?'👍'+tone:'Default'}</option>)}</select><button type="button" aria-label="Close emoji picker" onClick={()=>setEmojiOpen(false)} className="p-2"><X size={18}/></button></div>
                                    <div className="max-h-[min(32dvh,240px)] overflow-y-auto overscroll-contain">
                                    {!emojiQuery&&emojiRecent.length>0&&<div className="flex flex-wrap gap-1 mt-2" aria-label="Recent emojis">{emojiRecent.map(value=><button type="button" key={value} onClick={()=>insertEmoji(value)} className="p-2 text-xl">{value}</button>)}</div>}
                                    <div className="grid grid-cols-6 sm:grid-cols-10 gap-1 mt-2">{emojiChoices.filter(([value,name])=>name.includes(emojiQuery.trim().toLowerCase())||value.includes(emojiQuery.trim())).map(([value,name])=>{const glyph=/^(👍|👎|👏|🙌|🙏|👋|💪)$/.test(value)?value+emojiTone:value;return <button type="button" key={value} aria-label={name} title={name} onClick={()=>insertEmoji(glyph)} className="p-2 text-xl hover:bg-slate-100 rounded">{glyph}</button>;})}</div></div>
                                </section>}
                                <div className="max-w-4xl mx-auto mb-1 flex items-center justify-end gap-2 text-xs text-slate-600"><label htmlFor="direct-message-priority">Priority</label><select id="direct-message-priority" className="rounded border border-slate-200 bg-white px-2 py-1" value={messagePriority} onChange={e=>setMessagePriority(e.target.value)}><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select></div>
                                <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} className="flex gap-1 sm:gap-3 max-w-4xl mx-auto w-full">
                                    <div className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl flex items-center px-1 sm:px-2 focus-within:ring-2 focus-within:ring-indigo-50 focus-within:border-indigo-200 transition-all">
                                        <input className="flex-1 min-w-0 px-2 sm:px-3 py-3.5 bg-transparent border-none outline-none text-base md:text-xs font-medium text-slate-700 placeholder:text-slate-400" placeholder="Type a message..." value={inputText} onChange={(e) => setInputText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&prefs.sendCtrlEnter){e.preventDefault();if(e.ctrlKey)sendMessage();}}}/>
                                        <input ref={attachmentInputRef} type="file" className="hidden" aria-label="Choose file or photo to send" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void uploadAttachment(file);}}/>
                                        <button type="button" disabled={uploadingAttachment||cancelingUpload||!!selectedChat.members} aria-label="Choose GIF" title="Choose GIF" aria-expanded={gifOpen} onClick={()=>{setEmojiOpen(false);setStickerOpen(false);setGifOpen(v=>!v)}} className="shrink-0 rounded border border-slate-300 px-1 py-0.5 text-[10px] font-bold text-slate-500 hover:text-indigo-600 disabled:opacity-40">GIF</button>
                                        <button type="button" aria-label="Choose emoji" title="Choose emoji" aria-expanded={emojiOpen} onClick={()=>{setGifOpen(false);setStickerOpen(false);setEmojiOpen(v=>!v)}} className="p-1.5 text-lg shrink-0">😊</button>
                                        <button type="button" aria-label="Choose sticker" title="Choose sticker" aria-expanded={stickerOpen} disabled={!!selectedChat.members||uploadingAttachment||cancelingUpload} onClick={()=>{setGifOpen(false);setEmojiOpen(false);setStickerOpen(v=>!v)}} className="shrink-0 p-1 text-slate-500 disabled:opacity-40"><span aria-hidden="true" className="block rounded-md border border-current px-1 text-xs">★</span></button>
                                        <button type="button" disabled={uploadingAttachment} title="Attach photo or file" aria-label="Attach photo or file" onClick={()=>attachmentInputRef.current?.click()} className="p-2 text-slate-400 hover:text-indigo-600 transition-colors disabled:opacity-40"><ImageIcon size={18}/></button>
                                        <button type="button" disabled={uploadingAttachment} title="Attach document" aria-label="Attach document" onClick={()=>attachmentInputRef.current?.click()} className="p-2 text-slate-400 hover:text-indigo-600 transition-colors disabled:opacity-40"><UploadCloud size={18}/></button>
                                    </div>
                                    <button type="submit" className="bg-indigo-600 shrink-0 w-10 sm:w-12 h-12 flex items-center justify-center rounded-xl text-white shadow-lg shadow-indigo-100 hover:scale-105 active:scale-95 transition-all"><Send size={18}/></button>
                                </form>
                            </div>
                        </>
                    ) : ( 
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-300">
                             <div className="w-24 h-24 bg-white rounded-3xl flex items-center justify-center mb-6 shadow-sm border border-slate-100"><MessageSquare size={40} className="text-slate-200"/></div>
                             <p className="font-bold text-xs uppercase tracking-widest">Select a chat to begin</p>
                        </div> 
                    )}
                </div>
            </div>
        </div>
    );
};

// --- ADMIN CONTROL (Enhanced with Security & Password Reset) ---
const AdminPanel = ({ users, setUsers }) => {
    // ... existing AdminPanel code ...
    const [tab, setTab] = useState('users');
    const [newName, setNewName] = useState(''); 
    const [newEmail, setNewEmail] = useState(''); 
    const [newPassword, setNewPassword] = useState('');
    const [newPolicyName, setNewPolicyName] = useState('');
    const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(true);
    const [waitingRoomMsg, setWaitingRoomMsg] = useState('Please wait, the meeting host will let you in shortly.');
    const [branding, setBranding] = useState({ name: 'Nexus Workspace', siteLogo: null, loginLogo: null, favicon: null });
    const [policies, setPolicies] = useState(MOCK_POLICIES);
    const [showPolicyForm, setShowPolicyForm] = useState(false);
    const [logFilter, setLogFilter] = useState('All');

    const handleCreate = async (e) => {
        e.preventDefault();
        try {
          const result = await provisionUser(newName, newEmail, newPassword);
          setUsers(previous => [...previous, result.user]);
          setNewName(''); setNewEmail(''); setNewPassword('');
          alert('User created successfully');
        } catch (error) { alert(error.message); }
    };

    const handleCreatePolicy = (e) => {
        e.preventDefault();
        if(!newPolicyName) return;
        setPolicies([...policies, { id: Date.now(), name: newPolicyName, description: 'Custom policy set', members: 0, color: 'blue' }]);
        setNewPolicyName('');
        setShowPolicyForm(false);
    };

    const handleResetPassword = (name) => {
        alert('Password resets are disabled until a verified reset flow is implemented.');
    };

    const handleBrandUpload = (key, e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setBranding(prev => ({ ...prev, [key]: reader.result }));
            };
            reader.readAsDataURL(file);
        }
    };

    return (
        <div className="p-6 md:p-12 h-full max-w-6xl mx-auto overflow-y-auto">
            <header className="mb-10">
                <h1 className="text-3xl font-black text-slate-900 tracking-tight uppercase mb-2"><T>Admin Console</T></h1>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Global Configuration & Security</p>
            </header>
            
            <div className="flex gap-8 border-b border-slate-200 mb-10 overflow-x-auto no-scrollbar">
                {['users', 'groups', 'security', 'meetings', 'branding', 'logs'].map(t=>(
                    <button key={t} onClick={()=>setTab(t)} className={`pb-4 text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${tab===t ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}>{t}</button>
                ))}
            </div>

            {/* ... tabs content (users, groups, security, meetings, branding, logs) ... */}
            {tab === 'users' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                     {/* ... users tab content ... */}
                     <div className="lg:col-span-1">
                        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm sticky top-8">
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-6 flex items-center"><UserPlus size={16} className="mr-3 text-indigo-600"/> Provision Identity</h3>
                            <form onSubmit={handleCreate} className="space-y-4">
                                <input className="w-full bg-slate-50 p-4 rounded-xl text-[11px] font-bold outline-none" placeholder="Display Name" value={newName} onChange={e=>setNewName(e.target.value)} required />
                                <input className="w-full bg-slate-50 p-4 rounded-xl text-[11px] font-bold outline-none" placeholder="Email Address" value={newEmail} onChange={e=>setNewEmail(e.target.value)} required />
                                <input className="w-full bg-slate-50 p-4 rounded-xl text-[11px] font-bold outline-none" type="password" placeholder="Initial Password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required />
                                <button type="submit" className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold text-[9px] uppercase tracking-widest hover:bg-indigo-700">Enroll Member</button>
                            </form>
                        </div>
                    </div>
                    <div className="lg:col-span-2 bg-white rounded-[2.5rem] border border-slate-100 overflow-hidden shadow-sm">
                        <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                             {/* ... table content ... */}
                            <thead className="bg-slate-50/80 text-slate-400 font-bold uppercase text-[9px] tracking-widest border-b border-slate-100">
                                <tr><th className="p-6 pl-8">Identity</th><th className="p-6">Role</th><th className="p-6 text-right pr-8">Actions</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {users?.map(u => (
                                    <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                                        <td className="p-6 pl-8 flex items-center gap-4">
                                            <UserAvatar name={u.name} src={u.avatar} className="w-8 h-8 text-[10px]"/>
                                            <div><div className="font-bold text-slate-700 text-xs">{u.name}</div><div className="text-[9px] text-slate-400">{u.email}</div></div>
                                        </td>
                                        <td className="p-6"><span className={`px-2 py-1 rounded text-[9px] font-bold uppercase ${u.role==='Admin'?'bg-purple-100 text-purple-600':'bg-slate-100 text-slate-500'}`}>{u.role}</span></td>
                                        <td className="p-6 text-right pr-8 flex justify-end gap-2">
                                            <button onClick={()=>handleResetPassword(u.name)} className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg" title="Reset Password"><RotateCcw size={14}/></button>
                                            <button onClick={() => setUsers(users.filter(user => user.id !== u.id))} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={14}/></button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        </div>
                    </div>
                </div>
            )}
            
             {tab === 'groups' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    <div className="md:col-span-2 space-y-4">
                        {policies.map(policy => (
                            <div key={policy.id} className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex justify-between items-center group hover:border-indigo-100 transition-colors">
                                <div>
                                    <div className="flex items-center gap-3 mb-1">
                                        <h3 className="font-bold text-slate-800 text-sm">{policy.name}</h3>
                                        <span className={`px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide bg-${policy.color}-100 text-${policy.color}-600`}>{policy.members} Members</span>
                                    </div>
                                    <p className="text-[10px] text-slate-400 font-medium">{policy.description}</p>
                                </div>
                                <button className="p-3 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all">
                                    <Edit2 size={16}/>
                                </button>
                            </div>
                        ))}
                    </div>
                    <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm h-fit">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="font-black text-xs uppercase tracking-widest text-slate-400">New Policy</h3>
                            {showPolicyForm && <button onClick={()=>setShowPolicyForm(false)}><X size={16} className="text-slate-400"/></button>}
                        </div>
                        {showPolicyForm ? (
                            <form onSubmit={handleCreatePolicy} className="space-y-4">
                                <input autoFocus className="w-full bg-slate-50 p-4 rounded-xl text-[11px] font-bold outline-none border border-transparent focus:border-indigo-100 focus:bg-white transition-all" placeholder="Policy Name" value={newPolicyName} onChange={e=>setNewPolicyName(e.target.value)} />
                                <div className="space-y-2">
                                    <label className="text-[9px] font-bold text-slate-400 uppercase">Permissions</label>
                                    <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100">
                                        <div className="w-4 h-4 bg-indigo-600 rounded flex items-center justify-center"><CheckSquare size={10} className="text-white"/></div>
                                        <span className="text-[10px] font-bold text-slate-600">Video Access</span>
                                    </div>
                                    <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100 opacity-50">
                                        <div className="w-4 h-4 border-2 border-slate-300 rounded"></div>
                                        <span className="text-[10px] font-bold text-slate-600">Admin Control</span>
                                    </div>
                                </div>
                                <button className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-[9px] uppercase tracking-widest hover:bg-indigo-700 shadow-lg shadow-indigo-100">Create Group</button>
                            </form>
                        ) : (
                            <button onClick={()=>setShowPolicyForm(true)} className="w-full border-2 border-dashed border-slate-200 text-slate-400 py-4 rounded-2xl font-bold text-[10px] uppercase tracking-widest hover:border-indigo-300 hover:text-indigo-500 hover:bg-indigo-50 transition-all flex flex-col items-center gap-2">
                                <Plus size={24}/> Create Policy
                            </button>
                        )}
                    </div>
                </div>
            )}
            
            {tab === 'security' && (
                 <div className="grid md:grid-cols-2 gap-8">
                     {/* Security Content */}
                     <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm">
                         <div className="flex items-center gap-4 mb-8">
                             <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><Lock size={24}/></div>
                             <div>
                                 <h3 className="font-black text-slate-800">Authentication Policy</h3>
                                 <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wide">Login & Access Control</p>
                             </div>
                         </div>
                         <div className="space-y-6">
                             <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <div>
                                     <div className="font-bold text-xs text-slate-700">Two-Factor Enforcement</div>
                                     <div className="text-[9px] text-slate-400">Require 2FA for all admin accounts</div>
                                 </div>
                                 <div className="w-10 h-6 bg-indigo-600 rounded-full relative cursor-pointer"><div className="absolute right-1 top-1 w-4 h-4 bg-white rounded-full"></div></div>
                             </div>
                             <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <div>
                                     <div className="font-bold text-xs text-slate-700">Session Timeout</div>
                                     <div className="text-[9px] text-slate-400">Auto-lock after 15 minutes of inactivity</div>
                                 </div>
                                 <div className="w-10 h-6 bg-slate-200 rounded-full relative cursor-pointer"><div className="absolute left-1 top-1 w-4 h-4 bg-white rounded-full"></div></div>
                             </div>
                         </div>
                     </div>
                     <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm">
                         <h3 className="font-black text-slate-800 mb-6">Audit Logs</h3>
                         <div className="space-y-3">
                             {[1,2,3].map(i => (
                                 <div key={i} className="flex gap-4 items-start p-3 border-b border-slate-50 last:border-0">
                                     <div className="mt-1 w-2 h-2 rounded-full bg-orange-400"></div>
                                     <div>
                                         <div className="text-[10px] font-bold text-slate-700">Password Reset Requested</div>
                                         <div className="text-[9px] text-slate-400">User: Alice Chen • IP: 192.168.1.{i+40} • {i}h ago</div>
                                     </div>
                                 </div>
                             ))}
                         </div>
                     </div>
                 </div>
            )}
            
            {tab === 'meetings' && (
                 <div className="grid md:grid-cols-2 gap-8">
                     {/* Meetings Content */}
                     <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm">
                         <div className="flex items-center gap-4 mb-8">
                             <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><Clock size={24}/></div>
                             <div>
                                 <h3 className="font-black text-slate-800">Waiting Room</h3>
                                 <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wide">Guest Access Control</p>
                             </div>
                         </div>
                         <div className="space-y-8">
                             <div className="flex items-center justify-between">
                                 <div>
                                     <div className="font-bold text-xs text-slate-700">Enable Waiting Room</div>
                                     <div className="text-[9px] text-slate-400">All guests enter a holding area before joining</div>
                                 </div>
                                 <div 
                                    onClick={() => setWaitingRoomEnabled(!waitingRoomEnabled)}
                                    className={`w-12 h-7 rounded-full relative cursor-pointer transition-colors ${waitingRoomEnabled ? 'bg-indigo-600' : 'bg-slate-200'}`}
                                 >
                                    <div className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all ${waitingRoomEnabled ? 'left-6' : 'left-1'}`}></div>
                                 </div>
                             </div>
                             <div className={`transition-opacity duration-200 ${!waitingRoomEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
                                 <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-3">Custom Welcome Message</label>
                                 <textarea 
                                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-50 min-h-[100px] resize-none"
                                    value={waitingRoomMsg}
                                    onChange={(e) => setWaitingRoomMsg(e.target.value)}
                                 />
                             </div>
                             <div className={!waitingRoomEnabled ? 'opacity-50 pointer-events-none' : ''}>
                                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-3">Branding Asset</label>
                                <div className="flex items-center gap-4">
                                    <div className="w-16 h-16 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-300">
                                        <ImageIcon size={20}/>
                                    </div>
                                    <button className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-4 py-3 rounded-xl hover:bg-indigo-100 transition-colors">Upload Logo</button>
                                </div>
                             </div>
                         </div>
                     </div>
                     <div className="bg-white border border-slate-200 p-8 rounded-[3rem] shadow-sm flex flex-col items-center justify-center text-center relative overflow-hidden min-h-[400px]">
                         
                         <div className="relative z-10 p-8 bg-white rounded-3xl border border-slate-200 max-w-xs w-full shadow-sm">
                             <div className="w-12 h-12 bg-gradient-to-br from-indigo-600 to-violet-600 rounded-xl mx-auto mb-4 flex items-center justify-center text-white shadow-lg"><Video size={20}/></div>
                             <h4 className="text-slate-900 font-black text-lg mb-2 tracking-tight">{branding.name || 'Nexus'}</h4>
                             {waitingRoomEnabled ? (
                                 <div className="animate-in fade-in zoom-in duration-300">
                                    <div className="text-xs font-bold text-indigo-700 mb-6 uppercase tracking-widest">Waiting for host</div>
                                    <p className="text-[11px] text-slate-600 leading-relaxed font-medium">{waitingRoomMsg}</p>
                                    <div className="mt-6 flex justify-center gap-1">
                                        <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce"></div>
                                        <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce delay-75"></div>
                                        <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce delay-150"></div>
                                    </div>
                                 </div>
                             ) : (
                                 <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest py-8">Waiting room disabled</div>
                             )}
                         </div>
                         <p className="relative z-10 text-[9px] font-bold text-zinc-600 uppercase tracking-widest mt-8">Live Preview</p>
                     </div>
                 </div>
            )}
            
            {tab === 'branding' && (
                <div className="max-w-4xl mx-auto">
                    {/* Branding Content */}
                    <div className="bg-white p-12 rounded-[3.5rem] border border-slate-100 shadow-sm mb-8">
                        <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-4">
                            <div>
                                <h3 className="font-black text-lg text-slate-800 tracking-tight">Identity & Assets</h3>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Customize your workspace appearance</p>
                            </div>
                            <button className="bg-slate-900 text-white px-6 py-3 rounded-xl font-bold text-[10px] uppercase tracking-widest shadow-lg hover:bg-black transition-all w-full md:w-auto">Save Changes</button>
                        </div>
                        <div className="space-y-8">
                            <div>
                                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-3">Company Alias</label>
                                <input 
                                    className="w-full p-5 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 focus:ring-2 focus:ring-indigo-50 outline-none transition-all" 
                                    value={branding.name}
                                    onChange={(e) => setBranding({...branding, name: e.target.value})}
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {[
                                    { label: 'Site Logo', icon: <LayoutGrid size={24}/>, key: 'siteLogo', desc: 'Top-left header area' },
                                    { label: 'Login Screen', icon: <Lock size={24}/>, key: 'loginLogo', desc: 'Authentication portal' },
                                    { label: 'Favicon', icon: <GlobeIcon size={24}/>, key: 'favicon', desc: 'Browser tab icon' }
                                ].map((item) => (
                                    <div key={item.key} className="bg-slate-50 p-6 rounded-[2rem] border border-slate-100 flex flex-col items-center text-center group hover:bg-white hover:border-indigo-100 hover:shadow-lg transition-all relative overflow-hidden">
                                        <input 
                                            type="file" 
                                            className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                            onChange={(e) => handleBrandUpload(item.key, e)}
                                            accept="image/*"
                                        />
                                        <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center text-indigo-600 shadow-sm mb-4 border border-slate-100 group-hover:scale-110 transition-transform">
                                            {branding[item.key] ? <img src={branding[item.key]} className="w-10 h-10 object-contain"/> : item.icon}
                                        </div>
                                        <h4 className="font-bold text-xs text-slate-700 mb-1">{item.label}</h4>
                                        <p className="text-[9px] text-slate-400 font-medium">{item.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            
            {tab === 'logs' && (
                <div className="bg-white p-6 md:p-10 rounded-[3rem] border border-slate-100 shadow-sm">
                    {/* Logs Content */}
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                        <div>
                            <h3 className="font-black text-lg text-slate-800 tracking-tight">System Logs</h3>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Monitor activity and events</p>
                        </div>
                        <div className="flex gap-4">
                             <button className="px-4 py-2 bg-slate-50 text-slate-500 rounded-xl text-[10px] font-bold uppercase hover:bg-slate-100 transition-colors flex items-center gap-2"><Filter size={12}/> Filter</button>
                             <button className="px-4 py-2 bg-slate-50 text-slate-500 rounded-xl text-[10px] font-bold uppercase hover:bg-slate-100 transition-colors flex items-center gap-2"><Download size={12}/> Export</button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50 text-slate-400 font-bold uppercase text-[9px] tracking-widest">
                                <tr>
                                    <th className="p-4 rounded-l-xl pl-8">Event</th>
                                    <th className="p-4">User</th>
                                    <th className="p-4">Type</th>
                                    <th className="p-4">Time</th>
                                    <th className="p-4 rounded-r-xl text-right pr-8">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {MOCK_LOGS.map(log => (
                                    <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                                        <td className="p-4 pl-8 font-bold text-xs text-slate-700 min-w-[200px]">{log.event}</td>
                                        <td className="p-4 text-[10px] text-slate-500 font-medium">{log.user}</td>
                                        <td className="p-4"><span className="px-2 py-1 bg-slate-100 rounded text-[8px] font-bold text-slate-500 uppercase tracking-wide">{log.type}</span></td>
                                        <td className="p-4 text-[10px] text-slate-400 whitespace-nowrap">{log.time}</td>
                                        <td className="p-4 text-right pr-8">
                                            <span className={`px-2 py-1 rounded text-[8px] font-bold uppercase tracking-wide flex items-center justify-end gap-1 w-fit ml-auto ${log.status === 'Success' ? 'bg-green-50 text-green-600' : log.status === 'Warning' ? 'bg-orange-50 text-orange-600' : 'bg-red-50 text-red-600'}`}>
                                                {log.status === 'Success' ? <CheckCircle size={10}/> : <AlertCircle size={10}/>}
                                                {log.status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};

// --- MAIN APP ---

// Backed by the API. Prototype administrative controls must not appear as operational.
const SecureUserManagement = ({ users, setUsers }) => {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const addUser = async e => {
    e.preventDefault();
    setFeedback('');
    setBusy(true);
    try {
      const body = await provisionUser(form.name, form.email, form.password);
      setUsers(current => [...current, body.user]);
      setForm({ name: '', email: '', password: '' });
      setFeedback('User account created.');
    } catch (error) { setFeedback(error.message); }
    finally { setBusy(false); }
  };
  return (
    <section className="p-6 md:p-12 max-w-5xl mx-auto space-y-8">
      <h1 className="text-2xl font-bold">User Management</h1>
      <p className="text-sm text-slate-600">This section uses the authenticated account directory. Only administrators can create accounts.</p>
      <form onSubmit={addUser} className="grid gap-3 max-w-xl">
        <label htmlFor="admin-name">Full name</label>
        <input id="admin-name" required minLength={2} maxLength={120} className="border rounded-lg p-3" value={form.name} onChange={e => setForm({...form,name:e.target.value})}/>
        <label htmlFor="admin-email">Email address</label>
        <input id="admin-email" required type="email" className="border rounded-lg p-3" value={form.email} onChange={e => setForm({...form,email:e.target.value})}/>
        <label htmlFor="admin-password">Temporary password (at least 8 characters)</label>
        <input id="admin-password" required type="password" minLength={8} autoComplete="new-password" className="border rounded-lg p-3" value={form.password} onChange={e => setForm({...form,password:e.target.value})}/>
        <button type="submit" disabled={busy} className="bg-indigo-600 text-white p-3 rounded-lg disabled:opacity-60">{busy?'Creating account...':'Create account'}</button>
        {feedback && <p role="status" className="text-sm">{feedback}</p>}
      </form>
      <div className="overflow-auto">
        <table className="min-w-full text-sm text-left"><thead><tr className="border-b"><th className="p-3">Name</th><th className="p-3"><T>Email</T></th><th className="p-3">Role</th></tr></thead>
          <tbody>{users.map(u => <tr key={u.id} className="border-b"><td className="p-3">{u.name}</td><td className="p-3">{u.email}</td><td className="p-3">{u.role}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
};


const ChangeInitialPassword = ({ onComplete }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (newPassword !== repeatPassword) {setError('New passwords must match');return;}
    if (newPassword.length < 8 || newPassword === currentPassword) {setError('Use a different password with at least 8 characters');return;}
    setBusy(true);
    try {
      await rotateInitialPassword(currentPassword,newPassword);
      onComplete();
    } catch(e) {setError(e.message);}
    finally {setBusy(false);}
  }
  return <div className="min-h-screen flex justify-center items-center bg-slate-100 p-4">
    <form onSubmit={submit} className="bg-white rounded-2xl p-8 shadow max-w-md w-full grid gap-4">
      <h1 className="font-bold text-2xl">Change administrator password</h1>
      <p className="text-slate-600 text-sm">The initial admin password must be replaced before accessing NovaNexus. Your session will end after the password is changed.</p>
      <label htmlFor="current-password">Current password</label>
      <input id="current-password" className="border p-3 rounded" type="password" required value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/>
      <label htmlFor="new-password">New password (8+ characters)</label>
      <input id="new-password" className="border p-3 rounded" type="password" minLength={8} required value={newPassword} onChange={e=>setNewPassword(e.target.value)}/>
      <label htmlFor="repeat-password">Confirm new password</label>
      <input id="repeat-password" className="border p-3 rounded" type="password" minLength={8} required value={repeatPassword} onChange={e=>setRepeatPassword(e.target.value)}/>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} type="submit" className="bg-indigo-600 text-white p-3 rounded"> {busy?'Changing...':'Change password and sign in again'} </button>
    </form>
  </div>;
};

function App() {
  const {t:dashboardT}=useLocale();
  const [user, setUser] = useState(null);
  const [view, setView] = useState('auth'); 
  const [mobileChatThread,setMobileChatThread]=useState(false);
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [calendarDraft,setCalendarDraft]=useState(null);
  const scheduleChatMeeting=peer=>{const draft=chatMeetingDraft(peer);if(draft){setCalendarDraft(draft);setCurrentTab('schedule');}};
  const unread=useUnreadMessages(user,{notify:view==='meeting'||currentTab!=='chats'});
  const groupUnread=useGroupUnread(user);
  const appCatalog=useWorkspaceApps(user);
  const [mobileMore,setMobileMore]=useState(false);
  const [adminInitialTab,setAdminInitialTab] = useState('users');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [meetingRoom, setMeetingRoom] = useState(()=>/^\/[0-9]{8}\/?$/.test(window.location.pathname)?window.location.pathname.replaceAll('/',''):'');
  const [meetingOptions,setMeetingOptions]=useState({autoJoin:false,audioOnly:false,callId:null});
  const [guestConnection,setGuestConnection]=useState(null);
  const [users, setUsers] = useState([]);
  const {presence,setStatus} = usePresence(user);
  const usersWithPresence=users.map(member=>({...member,status:presence[String(member.id)]||'offline'}));
  const [authLoading, setAuthLoading] = useState(true);
  const [workspaceName,setWorkspaceName] = useState('NovaNexus Workspace');
  const [siteLogo,setSiteLogo] = useState('/nexus-workspace-logo.svg');
  const [sidebarIcon,setSidebarIcon] = useState('/nexus-workspace-icon.svg');
  const [visibleSiteLogo,setVisibleSiteLogo] = useState('');
  // Older square logo uploads may contain substantial transparent padding.
  // Trim only transparent edges at display time so existing saved logos fill the navigation header.
  useEffect(()=>{
    if(!siteLogo){setVisibleSiteLogo('');return;}
    let active=true;
    const logo=new Image();
    logo.onload=()=>{
      try{
        const w=logo.naturalWidth,h=logo.naturalHeight;
        if(!w||!h||w*h>12000000){if(active)setVisibleSiteLogo(siteLogo);return;}
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        if(!ctx){if(active)setVisibleSiteLogo(siteLogo);return;}
        ctx.drawImage(logo,0,0);
        const pixels=ctx.getImageData(0,0,w,h).data;
        let left=w,top=h,right=-1,bottom=-1;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          if(pixels[(y*w+x)*4+3]>12){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
        }
        if(right<left||bottom<top){if(active)setVisibleSiteLogo(siteLogo);return;}
        const pad=Math.ceil(Math.max(right-left+1,bottom-top+1)*0.04);
        left=Math.max(0,left-pad);top=Math.max(0,top-pad);right=Math.min(w-1,right+pad);bottom=Math.min(h-1,bottom+pad);
        const trimmed=document.createElement('canvas');trimmed.width=right-left+1;trimmed.height=bottom-top+1;
        trimmed.getContext('2d').drawImage(canvas,left,top,trimmed.width,trimmed.height,0,0,trimmed.width,trimmed.height);
        if(active)setVisibleSiteLogo(trimmed.toDataURL('image/png'));
      }catch{if(active)setVisibleSiteLogo(siteLogo);}
    };
    logo.onerror=()=>{if(active)setVisibleSiteLogo(siteLogo)};
    logo.src=siteLogo;
    return()=>{active=false};
  },[siteLogo]);
  const [brandingVersion,setBrandingVersion] = useState(0);
  useEffect(()=>{const refresh=()=>setBrandingVersion(v=>v+1);window.addEventListener('novanexus:branding-changed',refresh);return()=>window.removeEventListener('novanexus:branding-changed',refresh);},[]);
  useEffect(()=>{if(!user||user.must_change_password)return;fetch('/api/branding',{credentials:'same-origin'}).then(r=>r.json()).then(d=>{if(d?.branding){setWorkspaceName(d.branding.workspace_name||'NovaNexus Workspace');setSiteLogo(d.branding.site_logo||'/nexus-workspace-logo.svg');setSidebarIcon(d.branding.favicon||'/nexus-workspace-icon.svg');document.title=d.branding.workspace_name||'NovaNexus';if(d.branding.favicon){let link=document.querySelector('link[rel="icon"]');if(!link){link=document.createElement('link');link.rel='icon';document.head.appendChild(link);}link.href=d.branding.favicon;}}}).catch(()=>{});},[user,currentTab,brandingVersion]);
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pathRoom=/^\/([0-9]{8})\/?$/.exec(window.location.pathname)?.[1];
    const r = pathRoom||params.get('room');
    if (r&&/^[0-9]{8}$/.test(r)) setMeetingRoom(r);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await getSession();
        if (active) { setUser(data.user); const requestedRoom=/^\/([0-9]{8})\/?$/.exec(window.location.pathname)?.[1]||new URLSearchParams(window.location.search).get('room');if(!data.user.must_change_password&&!data.user.terms_required&&requestedRoom){try{const resume=readMeetingResume(window.sessionStorage,{room:requestedRoom,userId:Number(data.user.id)});if(resume)setMeetingOptions(resume);}catch{}} setView(data.user.must_change_password ? 'change-password' : data.user.terms_required ? 'terms' : (requestedRoom&&/^[0-9]{8}$/.test(requestedRoom)?'meeting':'dashboard')); }
      } catch (error) {
        console.error('Authentication service unavailable', error);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user||user.isGuest) return;
    fetchUsers()
      .then(data => setUsers(data.users))
      .catch(error => console.error(error));
  }, [user]);

  const startMeeting = async (room, options={}) => {
      let id=String(room||'').trim();
      let hostStart=false;
      if(!/^[0-9]{8}$/.test(id)){
        if(id && !['unavailable','new'].includes(id) && !/^(Meeting-|Call-|Video-)/.test(id)){
          window.alert('Meeting ID must be exactly 8 digits.');return;
        }
        try {
          const response=await fetch('/api/meetings/create',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'normal'})});
          const data=await response.json();
          if(!response.ok)throw new Error(data.error||'Unable to create meeting');
          id=data.room;
          hostStart=true;
        }catch(error){window.alert(error.message||'Unable to create meeting');return;}
      }
      try{clearMeetingResume(window.sessionStorage);}catch{}
      setMeetingOptions({autoJoin:hostStart||!!options.autoJoin,hostStart,audioOnly:!!options.audioOnly,callId:options.callId||null});
      setMeetingRoom(id);
      window.history.pushState({},'', '/'+id);
      setView('meeting');
  };

  const handleGuestJoin=(room,name,data)=>{
    // Public tunnel guests must use the browser-visible hostname for WSS.
    // The backend can see only the private Caddy/Cloudflare origin Host.
    setGuestConnection({...data,serverUrl:liveKitSignalingOrigin(window.location)});
    setUser({id:null,name,isGuest:true});
    setMeetingRoom(room);
    window.history.pushState({},'','/'+room);
    setMeetingOptions({autoJoin:!!data.autoJoin,audioOnly:false,callId:null});
    setView('meeting');
  };

  const handleUpdateProfile = (updatedUser) => {
      setUser(updatedUser);
  };

  const handleLogout = async () => {
    try{clearMeetingResume(window.sessionStorage);}catch{}
    try { await signOut(); }
    finally { setView('auth'); setUser(null); setUsers([]); }
  };
  
  // Clean handle end call to manage guest vs user redirection
  const handleMeetingEnd = () => {
      try{clearMeetingResume(window.sessionStorage);}catch{}
      if(meetingOptions.callId){
        fetch('/api/calls',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'end',callId:meetingOptions.callId})}).catch(()=>{});
      }
      window.history.replaceState({},'','/');
      setMeetingOptions({autoJoin:false,audioOnly:false,callId:null});
      if (user?.isGuest) {
          setGuestConnection(null);
          setMeetingRoom('');
          setUser(null);
          setView('auth');
      } else {
          setView('dashboard');
      }
  };

  if (authLoading) return <div className="min-h-screen flex items-center justify-center" role="status">Checking your session...</div>;
  if (view === 'change-password') return <ChangeInitialPassword onComplete={() => {setUser(null);setView('auth');}} />;
  if (user?.terms_required||view === 'terms') return <TermsConsent onAccepted={(updated)=>{setUser(updated);setView('dashboard')}} onSignOut={async()=>{try{await signOut()}finally{setUser(null);setView('auth')}}}/>;
  if (view === 'auth') return <AuthScreen setUser={setUser} setView={setView} prefilledRoom={meetingRoom} inviteRoom={/^\/([0-9]{8})\/?$/.exec(window.location.pathname)?.[1]||new URLSearchParams(window.location.search).get('room')} onGuestJoin={handleGuestJoin} />;
  if (view === 'meeting') return <>{unread.total>0&&<div role="status" className="fixed top-[max(8px,env(safe-area-inset-top))] right-2 z-[70] rounded-full bg-indigo-700 px-3 py-1 text-xs font-semibold text-white pointer-events-none">{unread.total>99?'99+':unread.total} unread messages</div>}<MeetingRoom roomId={meetingRoom} user={user} onEnd={handleMeetingEnd} resume={meetingOptions.resume===true} onJoined={()=>{if(!user?.isGuest){try{saveMeetingResume(window.sessionStorage,{room:meetingRoom,userId:Number(user?.id),audioOnly:meetingOptions.audioOnly,callId:meetingOptions.callId});}catch{}}}} autoJoin={meetingOptions.autoJoin} hostStart={meetingOptions.hostStart===true} audioOnly={meetingOptions.audioOnly} initialConnection={guestConnection} /></>; 

  return (
    // ... existing layout code ...
        <div className="nexus-app-shell h-[100dvh] w-full bg-[#f9fafb] flex font-sans text-slate-800 overflow-hidden selection:bg-indigo-100 selection:text-indigo-800 flex-col md:flex-row">
            <CallNotifications user={user} onJoin={startMeeting} />
            {/* Profile Modal */}
          {showProfile && (
              <ProfileSettingsModal 
                  user={user} 
                  onClose={() => setShowProfile(false)} 
                  onUpdate={handleUpdateProfile}
                  onSecurity={() => {setAdminInitialTab('security');setCurrentTab(user?.role==='Admin'?'admin':'security')}}
              />
          )}

          {/* Sidebar - Desktop */}
          <aside className={`bg-white border-r border-slate-100 flex-col justify-between hidden md:flex transition-all duration-300 relative z-20 ${sidebarCollapsed ? 'w-20' : 'w-64'}`}>
            <button onClick={() => setSidebarCollapsed(!sidebarCollapsed)} className="absolute -right-3 top-10 bg-white border border-slate-200 text-slate-400 p-1.5 rounded-full shadow-sm z-50 hover:text-indigo-600 transition-all hover:scale-110">
                {sidebarCollapsed ? <ChevronRight size={14}/> : <ArrowRight size={14} className="rotate-180"/>}
            </button>
            <div className="pt-8 min-h-0 overflow-y-auto">
              <div className={`flex items-center min-h-24 px-4 pb-8 overflow-hidden ${sidebarCollapsed?'justify-center':'justify-start'}`}>
                {sidebarCollapsed
                  ? <img src={sidebarIcon} onError={e=>{if(e.currentTarget.getAttribute('src')!=='/nexus-workspace-icon.svg')e.currentTarget.src='/nexus-workspace-icon.svg'}} alt={workspaceName} title={workspaceName} className="block h-12 w-12 shrink-0 object-contain"/>
                  : siteLogo
                  ? <img src={visibleSiteLogo||siteLogo} alt={workspaceName} title={workspaceName} className={`block object-contain object-left ${sidebarCollapsed?'max-h-12 max-w-12':'max-h-24 w-full max-w-[224px]'}`}/>
                  : <span className={`font-black tracking-tight text-slate-900 truncate ${sidebarCollapsed?'text-base':'text-lg'}`} title={workspaceName}>{sidebarCollapsed?(workspaceName||'N').slice(0,2):workspaceName}</span>}
              </div>
              <nav className="px-3 space-y-1">
                <NavItem icon={<LayoutGrid />} label="Overview" active={currentTab === 'dashboard'} onClick={() => setCurrentTab('dashboard')} collapsed={sidebarCollapsed} />
                <NavItem icon={<Users />} label="Groups" unread={groupUnread.total} active={currentTab === 'groups'} onClick={() => setCurrentTab('groups')} collapsed={sidebarCollapsed} />
                <NavItem icon={<MessageCircle />} label="Chat" unread={unread.total} active={currentTab === 'chats'} onClick={() => setCurrentTab('chats')} collapsed={sidebarCollapsed} />
                <NavItem icon={<Phone />} label="Calls" active={currentTab === 'calls'} onClick={() => setCurrentTab('calls')} collapsed={sidebarCollapsed} />
                <NavItem icon={<Calendar />} label="Schedule" active={currentTab === 'schedule'} onClick={() => setCurrentTab('schedule')} collapsed={sidebarCollapsed} />
                <NavItem icon={<Command />} label="Apps" active={currentTab === 'apps'} onClick={() => setCurrentTab('apps')} collapsed={sidebarCollapsed} />
                <NavItem icon={<Sparkles />} label="AI Assistant" active={currentTab === 'ai'} onClick={() => setCurrentTab('ai')} collapsed={sidebarCollapsed} />
                {user?.role === 'Admin' && <NavItem icon={<Shield />} label="Admin" active={currentTab === 'admin'} onClick={() => setCurrentTab('admin')} collapsed={sidebarCollapsed} />}
                <WorkspaceAppPins apps={appCatalog.apps} onNavigate={setCurrentTab} collapsed={sidebarCollapsed}/>
              </nav>
            </div>
            <div className="p-4 border-t border-slate-50">
                <button onClick={handleLogout} className="w-full flex items-center justify-center p-3 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all group font-bold">
                    <LogOut size={18} className="group-hover:-translate-x-1 transition-transform"/>
                    {!sidebarCollapsed && <span className="ml-3 text-[10px] uppercase tracking-widest font-black">Sign Out</span>}
                </button>
            </div>
          </aside>
          
          {/* Main Content */}
          <main className={`nexus-app-main flex-1 min-w-0 min-h-0 flex flex-col relative bg-white overflow-hidden h-full ${currentTab==='chats'&&mobileChatThread?'nexus-chat-thread pb-0':'pb-20'} md:pb-0`}>
            <header className={`${currentTab==='chats'?'hidden md:flex':'flex'} h-16 items-center justify-between px-3 md:px-6 z-20 border-b border-slate-50 bg-white/80 backdrop-blur-sm sticky top-0 shrink-0`}>
                {currentTab==='dashboard'&&<div className="md:hidden flex min-w-0 items-center gap-3"><button aria-label="Open navigation" onClick={()=>setMobileMore(v=>!v)} className="p-2"><Menu size={24}/></button><div className="flex h-12 w-[min(42vw,176px)] min-w-0 items-center justify-start overflow-visible"><img src={siteLogo||'/nexus-workspace-logo.svg'} alt={workspaceName} onError={e=>{if(e.currentTarget.getAttribute('src')!=='/nexus-workspace-logo.svg')e.currentTarget.src='/nexus-workspace-logo.svg'}} className="block h-full w-full object-contain object-left" style={{width:'100%',height:'100%',maxWidth:'100%',maxHeight:'100%',objectFit:'contain',objectPosition:'left center'}}/></div></div>}
                <div className={`${currentTab==='dashboard'?'hidden':'flex'} md:hidden text-slate-800 font-black tracking-tighter text-lg uppercase items-center gap-2`}>
                    <div className="bg-gradient-to-br from-indigo-600 to-violet-600 p-2 rounded-xl text-white shadow-md"><Command size={16} /></div>
                    Nexus
                </div>
                <div className="hidden md:block text-[10px] font-bold text-slate-400 uppercase tracking-widest">{new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
                <div className="flex items-center gap-3 sm:gap-6">
                    <span className={currentTab==='dashboard'?'hidden md:inline-flex':'inline-flex'}><PresenceSelect status={presence[String(user?.id)]||'offline'} onChange={setStatus}/></span>
                    <button type="button" aria-label="Open my profile" onClick={() => setShowProfile(true)} className="flex items-center gap-3 bg-white pl-1.5 pr-4 py-1.5 rounded-full border border-slate-100 shadow-sm hover:shadow-md transition-all cursor-pointer group">
                        <span className="relative"><UserAvatar name={user?.name} src={user?.avatar} className="w-7 h-7"/><PresenceBadge status={presence[String(user?.id)]||'offline'} size="xs" className="absolute -bottom-1 -right-1"/></span>
                        <span className="text-[10px] font-black uppercase text-slate-700 group-hover:text-indigo-600 transition-colors hidden sm:block">{user?.name}</span>
                    </button>
                </div>
            </header>

            <div className={`nexus-dashboard-scroll flex-1 min-w-0 min-h-0 ${currentTab === 'chats' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
                {currentTab === 'dashboard' && (
                    <><div className="hidden md:block"><DesktopOverview startMeeting={startMeeting} meetingRoom={meetingRoom} setMeetingRoom={setMeetingRoom} user={user} users={usersWithPresence} setCurrentTab={setCurrentTab} Avatar={UserAvatar}/></div>
                    <div className="md:hidden"><MobileOverview user={user} users={usersWithPresence} startMeeting={startMeeting} meetingRoom={meetingRoom} setMeetingRoom={setMeetingRoom} setCurrentTab={setCurrentTab} Avatar={UserAvatar}/></div>
                    </>
                )}
                {currentTab === 'groups' && <WorkspaceGroupHub user={user} users={usersWithPresence} unreadByGroup={groupUnread.byGroup} refreshUnread={groupUnread.refresh} />}
                {currentTab === 'chats' && <Messenger onSchedule={scheduleChatMeeting} users={usersWithPresence} currentUser={user} onThreadChange={setMobileChatThread} unreadByPeer={unread.byPeer} refreshUnread={unread.refresh} unreadByGroup={groupUnread.byGroup} refreshGroupUnread={groupUnread.refresh} />}
                {currentTab === 'calls' && <CallsPanel user={user} users={usersWithPresence} />}
                {currentTab === 'security' && <AccountSecurity user={user} />}
                {currentTab === 'schedule' && <SchedulePanel startMeeting={startMeeting} initialDraft={calendarDraft} onConsumeDraft={()=>setCalendarDraft(null)} />}
                {currentTab === 'ai' && <WorkspaceAssistant />}
                {currentTab === 'apps' && <WorkspaceApps user={user} catalog={appCatalog} onNavigate={setCurrentTab}/>}
                {currentTab === 'admin' && (user?.role === 'Admin' ? <AdminConsole users={users} setUsers={setUsers} initialTab={adminInitialTab} user={user} /> : <p className="p-12" role="alert">{dashboardT("Administrator access required.")}</p>)}
            </div>
          </main>
          
          {mobileMore&&currentTab==='dashboard'&&<div className="md:hidden fixed inset-0 z-[70] bg-black/30 flex items-end" onClick={()=>setMobileMore(false)}><section role="dialog" aria-modal="true" aria-label="More navigation" onClick={e=>e.stopPropagation()} className="w-full rounded-t-3xl bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"><div className="flex items-center justify-between mb-3"><h2 className="text-lg font-bold">More</h2><button aria-label="Close menu" onClick={()=>setMobileMore(false)}><X size={22}/></button></div>{[['schedule','Meetings'],['groups','Groups'],['apps','Apps'],['ai','AI Assistant'],['security','Account Security'],...(user?.role==='Admin'?[['admin','Admin']]:[])].map(([tab,label])=><button key={tab} className="block w-full border-b py-3 text-left" onClick={()=>{setMobileMore(false);setCurrentTab(tab)}}>{label}{tab==='groups'&&groupUnread.total>0&&<span className="ml-2 rounded-full bg-rose-600 px-2 py-0.5 text-xs text-white">{groupUnread.total>99?'99+':groupUnread.total}</span>}</button>)}<WorkspaceAppPins apps={appCatalog.apps} onNavigate={tab=>{setMobileMore(false);setCurrentTab(tab)}}/><div className="py-3"><PresenceSelect status={presence[String(user?.id)]||'offline'} onChange={setStatus}/></div><button className="py-3 text-red-600" onClick={handleLogout}>Sign out</button></section></div>}
          {currentTab==='dashboard'&&<nav aria-label="Dashboard navigation" className="md:hidden fixed bottom-0 left-0 right-0 z-50 grid grid-cols-5 gap-1 rounded-t-2xl border border-slate-200 bg-white p-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">{[[LayoutGrid,'Dashboard','dashboard'],[Video,'Meetings','schedule'],[MessageCircle,'Chat','chats'],[Phone,'Calls','calls'],[MoreVertical,'More','more']].map(([Icon,label,tab])=><button key={tab} onClick={()=>tab==='more'?setMobileMore(true):setCurrentTab(tab)} className={`flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold ${tab==='dashboard'?'bg-indigo-100 text-indigo-700':'text-slate-600'}`}><span className="relative"><Icon size={23}/>{tab==="chats"&&unread.total>0&&<span className="absolute -top-1 -right-2 rounded-full bg-rose-600 px-1 text-[9px] text-white">{unread.total>99?"99+":unread.total}</span>}</span>{label}</button>)}</nav>}
          {/* Mobile Navigation Bar */}
          <div className={`${currentTab==='dashboard'||(currentTab==='chats'&&mobileChatThread)?'hidden':'flex'} md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 p-4 pb-6 justify-around items-center z-50 shadow-[0_-5px_20px_-5px_rgba(0,0,0,0.1)]`}>
              <button onClick={() => setCurrentTab('dashboard')} className={`flex flex-col items-center gap-1 ${currentTab === 'dashboard' ? 'text-indigo-600' : 'text-slate-400'}`}>
                  <LayoutGrid size={24} />
                  <span className="text-[10px] font-bold"><T>Home</T></span>
              </button>
              <button onClick={() => setCurrentTab('chats')} className={`flex flex-col items-center gap-1 ${currentTab === 'chats' ? 'text-indigo-600' : 'text-slate-400'}`}>
                  <span className="relative"><MessageCircle size={24} />{unread.total>0&&<span className="absolute -top-1 -right-2 rounded-full bg-rose-600 px-1 text-[9px] text-white">{unread.total>99?"99+":unread.total}</span>}</span>
                  <span className="text-[10px] font-bold"><T>Chat</T></span>
              </button>
              <button onClick={() => setCurrentTab('calls')} className={`flex flex-col items-center gap-1 ${currentTab === 'calls' ? 'text-indigo-600' : 'text-slate-400'}`}><Phone size={24}/><span className="text-[10px] font-bold"><T>Calls</T></span></button>
               <button onClick={() => setCurrentTab('schedule')} className={`flex flex-col items-center gap-1 ${currentTab === 'schedule' ? 'text-indigo-600' : 'text-slate-400'}`}>
                  <Calendar size={24} />
                  <span className="text-[10px] font-bold">{dashboardT("Plan")}</span>
              </button>
              {user?.role === 'Admin' && <button onClick={() => setCurrentTab('admin')} className={`flex flex-col items-center gap-1 ${currentTab === 'admin' ? 'text-indigo-600' : 'text-slate-400'}`}>
                  <Shield size={24} />
                  <span className="text-[10px] font-bold">{dashboardT("Admin")}</span>
              </button>}
          </div>
        </div>
  );
}

export default function AppWithBoundary() {
    return <ErrorBoundary><App /></ErrorBoundary>;
}