import React,{useState} from 'react';
import {findGroupEmojis} from './group-expression.mjs';
import {chatStickers} from './chat-stickers.mjs';

export default function GroupExpressionPicker({mode,disabled,onEmoji,onSticker,onClose}){
 const [query,setQuery]=useState('');
 const emojis=mode==='emoji'?findGroupEmojis(query):[];
 const stickers=mode==='sticker'?chatStickers.filter(s=>s.label.toLowerCase().includes(query.trim().toLowerCase())):[];
 return <section aria-label={mode==='emoji'?'Emoji picker':'Sticker picker'} className="rounded-lg border p-2 bg-white space-y-2" onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
  <div className="flex gap-2"><input aria-label={mode==='emoji'?'Search emoji':'Search stickers'} placeholder="Search" className="min-w-0 flex-1 rounded border p-2 text-base" value={query} onChange={e=>setQuery(e.target.value)}/><button type="button" onClick={onClose} className="text-sm text-indigo-700">Close</button></div>
  <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto">{mode==='emoji'?emojis.map(([glyph,keywords])=><button key={glyph} type="button" title={keywords} aria-label={keywords} disabled={disabled} onClick={()=>onEmoji(glyph)} className="rounded p-2 text-xl hover:bg-slate-100 disabled:opacity-50">{glyph}</button>):stickers.map(s=><button key={s.id} type="button" disabled={disabled} onClick={()=>onSticker(s.id)} className="col-span-2 rounded-lg p-2 disabled:opacity-50" style={{background:s.color,color:s.ink}}><span className="block text-2xl">{s.glyph}</span><span className="block text-xs">{s.label}</span></button>)}</div>
  {!emojis.length&&!stickers.length&&<p className="text-sm text-slate-500">No matches.</p>}
 </section>;
}
