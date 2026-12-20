import React,{useState} from 'react';
import {X} from 'lucide-react';
import {findChatGifs} from './chat-gifs.mjs';
export default function ChatGifPicker({disabled,onChoose,onClose}){
 const [query,setQuery]=useState('');
 const items=findChatGifs(query);
 return <section aria-label="GIF picker" onKeyDown={e=>{if(e.key==='Escape')onClose()}} className="max-w-4xl mx-auto mb-2 rounded-xl border border-slate-200 bg-white p-2">
  <div className="flex items-center gap-2"><input aria-label="Search GIFs" placeholder="Search GIFs" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded border p-2 text-base"/><button type="button" aria-label="Close GIF picker" onClick={onClose} className="p-2"><X size={18}/></button></div>
  <div className="max-h-[min(32dvh,240px)] overflow-y-auto overscroll-contain mt-2">
   {!items.length&&<p className="text-sm text-slate-500 p-2">No matching GIFs.</p>}
   <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{items.map(g=><button type="button" disabled={disabled} onClick={()=>onChoose(g.id)} key={g.id} aria-label={'Send '+g.label+' GIF'} className="rounded-lg overflow-hidden border border-slate-100 hover:border-indigo-400 disabled:opacity-40"><img src={'data:image/gif;base64,'+g.base64} alt={g.label} className="w-full object-contain"/><span className="block text-xs p-1 text-slate-700">{g.label}</span></button>)}</div>
  </div>
 </section>;
}
