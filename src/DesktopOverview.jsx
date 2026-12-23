import React,{useEffect,useState} from 'react';
import {Video,Link as LinkIcon,Calendar,Clock,Users,Activity,ArrowRight,Phone,RefreshCw} from 'lucide-react';
import PersonalMeeting from './PersonalMeeting';
import {getCalendarEvents} from './auth-client';
import {PresenceBadge} from './PresenceBadge';

const card='min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const action='inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline';
function Heading({icon:Icon,title,children}){return <div className="mb-4 flex items-center justify-between gap-2"><h2 className="flex min-w-0 items-center gap-3 text-lg font-bold text-slate-900"><Icon size={22} className="shrink-0 text-indigo-600"/>{title}</h2>{children}</div>}
function useDashboardData(load){
 const [state,setState]=useState({data:null,error:false});
 useEffect(()=>{let active=true;const refresh=async()=>{try{const data=await load();if(active)setState({data,error:false})}catch{if(active)setState({data:null,error:true})}};refresh();const timer=setInterval(refresh,30000);return()=>{active=false;clearInterval(timer)}},[load]);
 return state;
}
async function request(path){const r=await fetch(path,{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Request failed');return r.json()}
const loadCalendar=()=>getCalendarEvents();
const loadCalls=()=>request('/api/calls');
const loadHealth=()=>request('/api/health');
const loadServices=()=>request('/api/dashboard/health');
function eventStart(e){return new Date(e.date+'T'+String(e.time).slice(0,5)+':00')}
function dateLabel(date){return date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}
function timeLabel(date){return date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}
function Empty({state,label}){return <p className="py-5 text-sm text-slate-500" role="status">{state.error?'Unable to load '+label:state.data?'No '+label+' to display.':'Loading '+label+'…'}</p>}
export default function DesktopOverview({startMeeting,meetingRoom,setMeetingRoom,user,users,setCurrentTab,Avatar}){
 const calendar=useDashboardData(loadCalendar),calls=useDashboardData(loadCalls),health=useDashboardData(loadHealth),serviceHealth=useDashboardData(loadServices);
 const upcoming=(calendar.data?.events||[]).filter(e=>eventStart(e).getTime()+Number(e.duration||0)*60000>Date.now()).sort((a,b)=>eventStart(a)-eventStart(b)).slice(0,4);
 const recent=[...(calls.data?.calls||[])].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,4);
 const members=users.filter(u=>u.active!==false).slice().sort((a,b)=>Number(b.status!=='offline')-Number(a.status!=='offline')).slice(0,5);
 const healthy=health.data?.status==='ok';
 return <section className="mx-auto max-w-[1800px] space-y-5 p-5 xl:p-7">
  <div className="grid grid-cols-2 gap-5">
   <button type="button" onClick={()=>startMeeting('unavailable')} className="relative flex min-h-32 items-center gap-5 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 to-violet-700 p-6 text-left text-white shadow-sm hover:brightness-110"><Video size={40} className="shrink-0"/><span className="relative z-10"><span className="block text-2xl font-bold">Start Video Meeting</span><span className="mt-2 block text-xs font-semibold text-indigo-100">Audio · Video · Screen sharing</span></span><Video size={90} className="absolute right-4 opacity-15"/></button>
   <section className={card}><Heading icon={LinkIcon} title="Join Session"/><form className="flex gap-3" onSubmit={e=>{e.preventDefault();if(/^[0-9]{8}$/.test(meetingRoom))startMeeting(meetingRoom)}}><input aria-label="Meeting number" inputMode="numeric" maxLength={8} value={meetingRoom} onChange={e=>setMeetingRoom(e.target.value)} placeholder="8-digit meeting number" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"/><button disabled={!/^[0-9]{8}$/.test(meetingRoom)} className="rounded-xl bg-indigo-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40">Connect</button></form></section>
  </div>
  <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><PersonalMeeting startMeeting={startMeeting} compact/><section className={card}><Heading icon={Calendar} title="Upcoming Meetings"><button className={action} onClick={()=>setCurrentTab('schedule')}>View calendar <ArrowRight size={15}/></button></Heading>
   {upcoming.length?upcoming.map(e=>{const d=eventStart(e);return <div key={e.id} className="flex items-center gap-3 border-t border-slate-100 py-3"><div className="shrink-0 rounded-lg bg-indigo-50 p-2 text-xs text-indigo-900"><div>{dateLabel(d)}</div><div>{timeLabel(d)}</div></div><div className="min-w-0 flex-1"><div className="truncate font-semibold text-sm">{e.title}</div><div className="text-xs text-slate-500">{e.duration} min · {(e.attendees||[]).length} invited</div></div>{e.link&&<button onClick={()=>setCurrentTab('schedule')} className={action}>Open</button>}</div>}):<Empty state={calendar} label="upcoming meetings"/>}
  </section></div>
  <div className="grid grid-cols-2 gap-5 2xl:grid-cols-3">
   <section className={card}><Heading icon={Clock} title="Recent Activity"><button onClick={()=>setCurrentTab('calls')} className={action}>View all <ArrowRight size={15}/></button></Heading>{recent.length?recent.map(c=>{const id=String(c.callerId)===String(user?.id)?c.recipientId:c.callerId;const name=users.find(u=>String(u.id)===String(id))?.name||(String(c.callerId)===String(user?.id)?c.recipientName:c.callerName)||'Former member';return <div key={c.id} className="flex gap-3 items-center border-t border-slate-100 py-3"><span className="rounded-lg bg-indigo-50 p-2 text-indigo-700">{c.audioOnly?<Phone size={18}/>:<Video size={18}/>}</span><div className="min-w-0"><div className="truncate text-sm font-semibold">{name}</div><div className="text-xs text-slate-500">{new Date(c.createdAt).toLocaleString()} · {c.status}</div></div></div>}):<Empty state={calls} label="recent calls"/>}</section>
   <section className={card}><Heading icon={Users} title="Active Team Members"><button className={action} onClick={()=>setCurrentTab('chats')}>View chats <ArrowRight size={15}/></button></Heading>{members.map(u=><div key={u.id} className="flex items-center gap-3 border-t border-slate-100 py-2.5"><Avatar name={u.name} src={u.avatar} className="h-10 w-10 shrink-0"/><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{u.name}</div><div className="truncate text-xs text-slate-500">{u.email}</div></div><span className="flex items-center gap-1 text-xs capitalize"><PresenceBadge status={u.status||'offline'} size="xs"/>{u.status||'offline'}</span>{String(u.id)!==String(user?.id)&&<button aria-label={'Call '+u.name} className="rounded-lg border border-slate-200 p-2 text-indigo-600" onClick={()=>window.dispatchEvent(new CustomEvent('novanexus:call',{detail:{recipientId:u.id,name:u.name,audioOnly:true}}))}><Phone size={16}/></button>}</div>)}</section>
   <section className={card}><Heading icon={Activity} title="System Status"/><div className="flex items-center justify-between border-t border-slate-100 py-3 text-sm"><span>Workspace API</span><span className={healthy?'font-semibold text-green-700':'text-slate-500'}>{healthy?'Online':health.error?'Unavailable':health.data?'Unknown':'Checking…'}</span></div>{[['media','Video / Media Server'],['turn','TURN / STUN'],['recording','Recording Service'],['storage','Storage']].map(([key,label])=>{const service=serviceHealth.data?.services?.[key];return <div key={key} className="border-t border-slate-100 py-3 text-sm"><div className="flex items-center justify-between gap-3"><span>{label}</span><span className={service?.status==='reachable'||service?.status==='measured'?'text-green-700':service?.status==='unreachable'?'text-red-700':'text-amber-700'}>{service?.status==='measured'&&Number.isFinite(service.bytes)?(service.bytes/1073741824).toFixed(2)+' GiB DB':service?.status|| (serviceHealth.error?'Unavailable':'Checking…')}</span></div>{service?.detail&&<p className="mt-1 text-xs text-slate-500">{service.detail}</p>}</div>})}</section>
  </div>
 </section>
}
