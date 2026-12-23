import {useCallback,useEffect,useRef,useState} from 'react';

export default function useGroupUnread(user){
 const userId=user?.isGuest?null:user?.id;
 const [state,setState]=useState({userId:null,total:0,byGroup:{}});
 const run=useRef(()=>{});
 const refresh=useCallback(()=>run.current(),[]);
 useEffect(()=>{
  setState({userId,total:0,byGroup:{}});
  if(!userId)return;
  let active=true,busy=false,queued=false,timer;
  const controller=new AbortController();
  async function poll(){
   if(!active)return;
   if(busy){queued=true;return;}
   busy=true;clearTimeout(timer);
   try{
    const response=await fetch('/api/collaboration/groups/unread',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
    if(response.status===401||response.status===403){if(active)setState({userId,total:0,byGroup:{}});return;}
    if(!response.ok)return;
    const data=await response.json();if(!active||!Array.isArray(data.groups))return;
    const byGroup={};
    for(const entry of data.groups){
     const group=Number(entry.group),count=Number(entry.count);
     if(Number.isSafeInteger(group)&&group>0&&Number.isSafeInteger(count)&&count>0)byGroup[group]=count;
    }
    setState({userId,total:Object.values(byGroup).reduce((a,b)=>a+b,0),byGroup});
   }catch{}finally{
    busy=false;
    if(active){if(queued){queued=false;void poll();}else timer=setTimeout(poll,8000);}
   }
  }
  run.current=poll;void poll();
  const visible=()=>{if(document.visibilityState==='visible')void poll();};
  window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
  return()=>{active=false;controller.abort();clearTimeout(timer);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);run.current=()=>{};};
 },[userId]);
 return {...(state.userId===userId?state:{total:0,byGroup:{}}),refresh};
}
