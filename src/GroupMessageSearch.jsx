import React,{useEffect,useRef,useState} from 'react';
import {Search,X} from 'lucide-react';
import {GiphyMessage} from './GiphyChat';
import {groupSearchTerm,mergeGroupSearchPage} from './group-search.mjs';

export default function GroupMessageSearch({group,onDenied,filesOnly=false,giphyConfig}){
 const [query,setQuery]=useState(''),[submitted,setSubmitted]=useState(''),[results,setResults]=useState([]),[next,setNext]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const active=useRef(null),resultRef=useRef([]);
 useEffect(()=>{if(filesOnly)void search('');return ()=>active.current?.abort();},[]);
 async function search(term,before=0){
  active.current?.abort();const controller=new AbortController();active.current=controller;
  setBusy(true);setError('');
  if(!before){resultRef.current=[];setResults([]);setNext(0);setSubmitted(term);}
  try{
   const response=await fetch('/api/collaboration/groups/search',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({group:group.id,query:term,before,filesOnly}),signal:controller.signal});
   const data=await response.json().catch(()=>({}));
   if(controller.signal.aborted)return;
   if(!response.ok){
    if(response.status===401||response.status===403){resultRef.current=[];setResults([]);setNext(0);onDenied?.();}
    throw Error(data.error||'Search unavailable');
   }
   const page=mergeGroupSearchPage(resultRef.current,data,before);resultRef.current=page.results;setResults(page.results);setNext(page.next);
  }catch(e){if(!controller.signal.aborted)setError(e.message);}
  finally{if(active.current===controller){active.current=null;setBusy(false);}}
 }
 const {text:term,valid}=groupSearchTerm(query,filesOnly);
 function clear(){active.current?.abort();active.current=null;resultRef.current=[];setQuery('');setSubmitted('');setResults([]);setNext(0);setError('');setBusy(false);if(filesOnly)void search('');}
 return <section className="rounded-lg border p-3 space-y-2" aria-label={filesOnly?"Shared group files":"Search group messages"}>
  <form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(valid)void search(term);}}>
   <input aria-label={filesOnly?"Filter shared files":"Search message history"} className="min-w-0 flex-1 rounded border p-2 text-base" placeholder={filesOnly?"Filter by filename":"Search messages and filenames"} value={query} onChange={e=>setQuery(e.target.value)}/>
   {(query||submitted)&&<button type="button" aria-label="Clear search" onClick={clear} className="rounded border p-2 text-slate-600"><X size={18}/></button>}
   <button type="submit" disabled={!valid||busy} className="rounded bg-indigo-600 text-white p-2 disabled:opacity-50" aria-label="Search"><Search size={18}/></button>
  </form>
  {!valid&&query.trim()&&<p className="text-xs text-slate-500">Enter 2–100 UTF-8 bytes to search.</p>}
  {results.length>0&&<p role="status" className="text-xs text-slate-500">{results.length} {filesOnly?'files':'results'} loaded{next>0?' · More available':''}</p>}
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  {busy&&<p role="status" className="text-sm text-slate-500">{filesOnly?'Loading files…':'Searching…'}</p>}
  {!busy&&(submitted||filesOnly)&&!results.length&&!error&&<p className="text-sm text-slate-500">{submitted?`No matches for “${submitted}”.`:"No shared files yet."}</p>}
  <div className="max-h-64 overflow-y-auto space-y-2">{results.map(m=><article key={m.id} className="rounded border p-2 text-sm"><div className="flex flex-wrap gap-2 text-xs text-slate-500"><strong>{m.senderName}</strong><time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time></div>{!filesOnly&&<div className="whitespace-pre-wrap break-words"><GiphyMessage text={m.text} config={giphyConfig}/></div>}{m.attachment&&<a download href={'/api/collaboration/groups/attachment?group='+encodeURIComponent(group.id)+'&id='+encodeURIComponent(m.id)} className="text-indigo-700 underline break-all">{m.attachment.name}</a>}</article>)}</div>
  {next>0&&<button type="button" disabled={busy} onClick={()=>search(submitted,next)} className="text-sm text-indigo-700 font-semibold disabled:opacity-50">More results</button>}
 </section>;
}
