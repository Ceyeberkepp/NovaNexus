import {useEffect,useRef,useState,useCallback} from 'react';
import {readChatPreferences} from './ChatPreferences';

export default function useUnreadMessages(user,{notify=false}={}){
 const userId=user?.isGuest?null:user?.id;
 const [state,setState]=useState({total:0,byPeer:{}});
 const refreshRef=useRef(()=>{});
 const notifyRef=useRef(notify);notifyRef.current=notify;
 const refresh=useCallback(()=>refreshRef.current(),[]);
 useEffect(()=>{
  setState({total:0,byPeer:{}});
  if(!userId)return;
  let active=true,busy=false,timer,baseline=false;const seen={};
  const controller=new AbortController();
  async function poll(){
   if(!active||busy)return;busy=true;clearTimeout(timer);
   try{
    const response=await fetch('/api/messages/unread',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!response.ok)return;
    const data=await response.json();if(!active)return;
    const byPeer={};let arrived=false;
    for(const p of data.peers||[]){const peer=Number(p.peer),count=Number(p.count),last=Number(p.last);if(!Number.isSafeInteger(peer)||peer<=0||!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(last)||last<1)continue;byPeer[peer]=count;if(baseline&&last>(seen[peer]||0))arrived=true;seen[peer]=Math.max(seen[peer]||0,last);}
    const total=Object.values(byPeer).reduce((a,b)=>a+b,0);
    setState({total,byPeer});baseline=true;
    if(arrived&&notifyRef.current&&readChatPreferences(userId).desktopNotifications&&'Notification' in window&&Notification.permission==='granted'){
      try{new Notification('NovaNexus',{body:'You have new messages waiting.'});}catch{}
    }
   }catch{}finally{busy=false;if(active)timer=setTimeout(poll,8000);}
  }
  refreshRef.current=poll;void poll();
  window.addEventListener('focus',poll);document.addEventListener('visibilitychange',poll);
  return()=>{active=false;controller.abort();clearTimeout(timer);window.removeEventListener('focus',poll);document.removeEventListener('visibilitychange',poll);refreshRef.current=()=>{};};
 },[userId]);
 return {...state,refresh};
}
