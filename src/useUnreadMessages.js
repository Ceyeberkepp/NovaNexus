import {useEffect,useRef,useState,useCallback} from 'react';
import {readChatPreferences} from './ChatPreferences';
import {createUnreadRefreshLoop,unreadStateForAccount} from './unread-refresh-loop.mjs';

export default function useUnreadMessages(user,{notify=false}={}){
 const userId=user?.isGuest?null:user?.id;
 const [state,setState]=useState({userId:null,total:0,byPeer:{}});
 const refreshRef=useRef(()=>{});
 const notifyRef=useRef(notify);notifyRef.current=notify;
 const refresh=useCallback(()=>refreshRef.current(),[]);
 useEffect(()=>{
  setState({userId,total:0,byPeer:{}});
  if(!userId)return;
  let active=true,baseline=false;const seen={};
  const controller=new AbortController();
  async function poll(){
   if(!active)return;
   try{
    const response=await fetch('/api/messages/unread',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!response.ok)return;
    const data=await response.json();if(!active)return;
    const byPeer={};let arrived=false;
    for(const p of data.peers||[]){const peer=Number(p.peer),count=Number(p.count),last=Number(p.last);if(!Number.isSafeInteger(peer)||peer<=0||!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(last)||last<1)continue;byPeer[peer]=count;if(baseline&&last>(seen[peer]||0))arrived=true;seen[peer]=Math.max(seen[peer]||0,last);}
    const total=Object.values(byPeer).reduce((a,b)=>a+b,0);
    setState({userId,total,byPeer});baseline=true;
    if(arrived&&notifyRef.current&&readChatPreferences(userId).desktopNotifications&&'Notification' in window&&Notification.permission==='granted'){
      try{new Notification('NovaNexus',{body:'You have new messages waiting.'});}catch{}
    }
   }catch{}
  }
  const loop=createUnreadRefreshLoop(poll);
  refreshRef.current=loop.refresh;void loop.refresh();
  const focus=()=>{void loop.refresh();};
  const visible=()=>{if(document.visibilityState==='visible')focus();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',visible);
  return()=>{active=false;loop.dispose();controller.abort();window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',visible);refreshRef.current=()=>{};};
 },[userId]);
 return {...unreadStateForAccount(state,userId),refresh};
}
