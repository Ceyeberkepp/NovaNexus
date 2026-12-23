import React,{useEffect,useState} from 'react';
import {X} from 'lucide-react';
import {findChatGifs} from './chat-gifs.mjs';
import {requestGiphy} from './giphy-chat.mjs';
import {GiphyAttribution} from './GiphyChat';
export default function ChatGifPicker({disabled,onChoose,onGiphy,onClose,config}){
 const [query,setQuery]=useState(''),[source,setSource]=useState('giphy'),[state,setState]=useState({items:[],query:null,key:null,error:''});
 const live=source==='giphy'&&!!config?.key;
 useEffect(()=>{if(!live)return;const controller=new AbortController();
  const timer=setTimeout(()=>requestGiphy(config.key,{query},controller.signal).then(items=>{if(!controller.signal.aborted)setState({items,query,key:config.key,error:''});}).catch(e=>{if(!controller.signal.aborted)setState({items:[],query,key:config.key,error:e.message});}),query?400:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[live,config?.key,query]);
 const builtIn=findChatGifs(query),matching=state.query===query&&state.key===config?.key;
 const items=live?(matching?state.items:[]):builtIn;
 return <section aria-label="GIF picker" onKeyDown={e=>{if(e.key==='Escape')onClose()}} className="max-w-4xl mx-auto mb-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
  <div className="flex items-center gap-2"><input aria-label="Search GIFs" placeholder={live?'Search GIPHY':'Search built-in GIFs'} maxLength={50} value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-base"/><button type="button" aria-label="Close GIF picker" onClick={onClose} className="p-2"><X size={18}/></button></div>
  <div className="flex items-center justify-between gap-2 mt-2"><div className="flex gap-1"><button type="button" disabled={!config?.key} aria-pressed={live} onClick={()=>setSource('giphy')} className={'px-3 py-1 rounded-lg text-xs font-semibold '+(live?'bg-indigo-100 text-indigo-700':'text-slate-500')}>GIPHY</button><button type="button" aria-pressed={!live} onClick={()=>setSource('built-in')} className={'px-3 py-1 rounded-lg text-xs font-semibold '+(!live?'bg-indigo-100 text-indigo-700':'text-slate-500')}>Built-in</button></div>{live&&<GiphyAttribution/>}</div>
  {config?.loading&&<p role="status" className="text-xs text-slate-500 mt-1">Checking GIPHY availability…</p>}
  {!config?.loading&&!config?.key&&<p className="text-xs text-slate-500 mt-1">GIPHY is not configured. Built-in GIFs are available.</p>}
  {live&&matching&&state.error&&<p role="alert" className="text-sm text-rose-700 mt-2">{state.error}</p>}
  {live&&!matching&&<p role="status" className="text-xs text-slate-500 mt-2">Loading GIFs…</p>}
  <div className="max-h-[min(40dvh,320px)] overflow-y-auto overscroll-contain mt-2">
   {!(live&&!matching)&&!items.length&&!(live&&state.error)&&<p className="text-sm text-slate-500 p-2">No matching GIFs.</p>}
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{items.map((g,index)=>g?<button type="button" disabled={disabled} onClick={()=>live?onGiphy(g.id):onChoose(g.id)} key={g.id+':'+index} aria-label={'Send '+g.label+' GIF'} className="rounded-lg overflow-hidden border border-slate-100 hover:border-indigo-400 disabled:opacity-40"><img src={live?g.url:'data:image/gif;base64,'+g.base64} alt={g.label} referrerPolicy="no-referrer" loading="lazy" className="w-full h-24 object-contain bg-slate-50"/><span className="block text-xs p-1 text-slate-700 truncate">{g.label}</span></button>:<div key={'unavailable:'+index} className="h-24 rounded bg-slate-50 flex items-center justify-center text-xs text-slate-400">Unavailable</div>)}</div>
  </div>
 </section>;
}
