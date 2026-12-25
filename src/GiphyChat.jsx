import React,{useEffect,useRef,useState} from 'react';
import {parseGifReference,requestGiphy,failGiphyImage} from './giphy-chat.mjs';
export function useGiphyConfig(scope){
 const [config,setConfig]=useState({scope:null,key:'',loading:true});
 useEffect(()=>{const controller=new AbortController();
  fetch('/api/messages/giphy/config?scope='+encodeURIComponent(scope),{credentials:'same-origin',cache:'no-store',signal:controller.signal})
   .then(r=>r.ok?r.json():{}).then(d=>{if(!controller.signal.aborted)setConfig({scope,key:typeof d.key==='string'?d.key:'',loading:false});})
   .catch(()=>{if(!controller.signal.aborted)setConfig({scope,key:'',loading:false});});
  return()=>controller.abort();
 },[scope]);
 return config.scope===scope?config:{key:'',loading:true};
}
export function GiphyAttribution(){
 return <a href="https://giphy.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-current">Powered by GIPHY</a>;
}
export function GiphyMessage({text,config}){
 const [attempt,setAttempt]=useState(0),id=parseGifReference(text),[visible,setVisible]=useState(false),[state,setState]=useState({id:null,key:null,item:null,failed:false});const target=useRef(null);
 useEffect(()=>{if(!id||!target.current)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}});observer.observe(target.current);return()=>observer.disconnect();},[id]);
 useEffect(()=>{if(!id||!config?.key||!visible)return;const controller=new AbortController();
  requestGiphy(config.key,{id},controller.signal).then(item=>{if(!controller.signal.aborted)setState({id,key:config.key,attempt,item,failed:!item});}).catch(()=>{if(!controller.signal.aborted)setState({id,key:config.key,attempt,item:null,failed:true});});
  return()=>controller.abort();
 },[id,config?.key,visible,attempt]);
 if(!id)return text;
 const match=state.id===id&&state.key===config?.key&&state.attempt===attempt;
 return <div ref={target} className="space-y-1 min-h-10">
  {match&&state.item?<img key={id+':'+attempt+':'+state.item.url} src={state.item.url} onError={()=>setState(previous=>failGiphyImage(previous,{id,key:config.key,attempt,url:state.item.url}))} alt={state.item.label} referrerPolicy="no-referrer" loading="lazy" className="max-h-64 max-w-full rounded-lg object-contain"/>:<span className="text-xs">{config?.loading||config?.key&&(!match||!state.failed)?'Loading GIF…':'GIF unavailable'}</span>}
  {match&&state.failed&&config?.key&&<button type="button" onClick={()=>setAttempt(n=>n+1)} className="block rounded border border-current px-2 py-1 text-xs">Retry GIF</button>}
  <div><GiphyAttribution/></div>
 </div>;
}
