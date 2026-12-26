import React,{useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {findChatGifs} from './chat-gifs.mjs';
import {requestGiphyPage,normalizeGiphyQuery} from './giphy-chat.mjs';
import {GiphyAttribution} from './GiphyChat';
function GifTile({g,live,disabled,onChoose,onGiphy}){
 const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 if(failed)return <button type="button" disabled={disabled} onClick={()=>{setFailed(false);setRetry(n=>n+1)}} aria-label={'Retry preview for '+g.label} className="rounded-lg border border-slate-200 bg-slate-50 p-2 min-h-24 text-xs text-slate-600 disabled:opacity-40"><span className="block font-semibold">Preview unavailable</span><span>Retry GIF</span></button>;
 return <button type="button" disabled={disabled} onClick={()=>live?onGiphy(g.id):onChoose(g.id)} aria-label={'Send '+g.label+' GIF'} className="rounded-lg overflow-hidden border border-slate-100 hover:border-indigo-400 disabled:opacity-40"><img key={retry} src={live?g.url:'data:image/gif;base64,'+g.base64} alt={g.label} onError={()=>setFailed(true)} referrerPolicy="no-referrer" loading="lazy" className="w-full h-24 object-contain bg-slate-50"/><span className="block text-xs p-1 text-slate-700 truncate">{g.label}</span></button>;
}
export default function ChatGifPicker({disabled,onChoose,onGiphy,onClose,config}){
 const [query,setQuery]=useState(''),[source,setSource]=useState('giphy'),[state,setState]=useState({items:[],query:null,key:null,error:''});
 const [attempt,setAttempt]=useState(0),term=normalizeGiphyQuery(query);
 const moreRequest=useRef(null),[moreBusy,setMoreBusy]=useState(false),[moreError,setMoreError]=useState('');
 const live=source==='giphy'&&!!config?.key;
 useEffect(()=>{setMoreBusy(false);setMoreError('');if(!live)return;const controller=new AbortController();
  const timer=setTimeout(()=>requestGiphyPage(config.key,{query:term},controller.signal).then(page=>{if(!controller.signal.aborted)setState({...page,query:term,key:config.key,attempt,error:''});}).catch(e=>{if(!controller.signal.aborted)setState({items:[],query:term,key:config.key,attempt,error:e.message});}),term?400:0);
  return()=>{clearTimeout(timer);controller.abort();moreRequest.current?.abort();moreRequest.current=null;};
 },[live,config?.key,term,attempt]);
 const builtIn=findChatGifs(query),matching=state.query===term&&state.key===config?.key&&state.attempt===attempt;
 const items=live?(matching?state.items:[]):builtIn;
 async function loadMore(){
  const offset=state.nextOffset;if(disabled||!live||!matching||!Number.isSafeInteger(offset)||moreRequest.current||items.length>=240)return;
  const controller=new AbortController();moreRequest.current=controller;setMoreBusy(true);setMoreError('');
  try{const page=await requestGiphyPage(config.key,{query:term,offset},controller.signal);if(!controller.signal.aborted)setState(previous=>previous.query===term&&previous.key===config.key&&previous.attempt===attempt&&previous.nextOffset===offset?{...previous,items:[...previous.items,...page.items].slice(0,240),nextOffset:page.nextOffset}:previous);}
  catch(e){if(!controller.signal.aborted)setMoreError(e.message);}
  finally{if(moreRequest.current===controller){moreRequest.current=null;setMoreBusy(false);}}
 }
 return <section aria-label="GIF picker" onKeyDown={e=>{if(e.key==='Escape')onClose()}} className="max-w-4xl mx-auto mb-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
  <div className="flex items-center gap-2"><input aria-label="Search GIFs" placeholder={live?'Search GIPHY':'Search built-in GIFs'} maxLength={50} value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-base"/><button type="button" aria-label="Close GIF picker" onClick={onClose} className="p-2"><X size={18}/></button></div>
  <div className="flex items-center justify-between gap-2 mt-2"><div className="flex gap-1"><button type="button" disabled={!config?.key} aria-pressed={live} onClick={()=>setSource('giphy')} className={'px-3 py-1 rounded-lg text-xs font-semibold '+(live?'bg-indigo-100 text-indigo-700':'text-slate-500')}>GIPHY</button><button type="button" aria-pressed={!live} onClick={()=>setSource('built-in')} className={'px-3 py-1 rounded-lg text-xs font-semibold '+(!live?'bg-indigo-100 text-indigo-700':'text-slate-500')}>Built-in</button></div>{live&&<GiphyAttribution/>}</div>
  {config?.loading&&<p role="status" className="text-xs text-slate-500 mt-1">Checking GIPHY availability…</p>}
  {config?.error&&<div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-rose-700"><p role="alert" className="flex-1">{config.error} Built-in GIFs are available.</p><button type="button" disabled={disabled} onClick={config.retry} className="rounded border border-rose-200 px-2 py-1 font-semibold disabled:opacity-50">Retry GIPHY</button></div>}
  {!config?.loading&&!config?.key&&!config?.error&&<p className="text-xs text-slate-500 mt-1">GIPHY is not configured. Built-in GIFs are available.</p>}
  {live&&matching&&state.error&&<div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-2 text-sm text-rose-700"><p role="alert" className="flex-1">{state.error}</p><button type="button" disabled={disabled} onClick={()=>setAttempt(n=>n+1)} className="rounded-lg border border-rose-200 bg-white px-3 py-1 font-semibold disabled:opacity-50">Retry</button></div>}
  {live&&!matching&&<p role="status" className="text-xs text-slate-500 mt-2">Loading GIFs…</p>}
  <div className="max-h-[min(40dvh,320px)] overflow-y-auto overscroll-contain mt-2">
   {!(live&&!matching)&&!items.some(Boolean)&&!(live&&state.error)&&<p className="text-sm text-slate-500 p-2">{live&&!term?'No trending GIFs are available.':'No matching GIFs.'}</p>}
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{items.some(Boolean)&&items.map((g,index)=>g?<GifTile key={JSON.stringify([live,term,attempt,g.id,g.url,index])} g={g} live={live} disabled={disabled} onChoose={onChoose} onGiphy={onGiphy}/>:<div key={'unavailable:'+index} className="h-24 rounded bg-slate-50 flex items-center justify-center text-xs text-slate-400">Unavailable</div>)}</div>
   {live&&matching&&Number.isSafeInteger(state.nextOffset)&&items.length<240&&<div className="mt-3 space-y-2 text-center">{moreError&&<p role="alert" className="text-xs text-rose-700">{moreError}</p>}<button type="button" disabled={disabled||moreBusy} onClick={loadMore} className="w-full rounded-lg border border-indigo-200 px-3 py-2 text-sm text-indigo-700 font-semibold disabled:opacity-50">{moreBusy?'Loading more…':moreError?'Retry loading more':'Load more GIFs'}</button></div>}
   {live&&matching&&items.length>=240&&Number.isSafeInteger(state.nextOffset)&&<p className="mt-2 text-center text-xs text-slate-500">Showing up to 240 results. Refine your search for more.</p>}
  </div>
 </section>;
}
