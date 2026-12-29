import React from 'react';

// The three expressions share a single composer entry point. Existing pickers
// retain their search, accessibility and send behavior.
export default function ExpressionTabs({mode,onChange,onClose,disabled=false}){
  return <div role="group" aria-label="Expression categories" className="mb-2 max-w-4xl mx-auto flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5" onKeyDown={e=>{if(e.key==='Escape')onClose()}}>
    { [['emoji','Emoji'],['gif','GIFs'],['sticker','Stickers']].map(([id,label])=><button key={id} type="button" aria-pressed={mode===id} disabled={disabled&&id!=='emoji'} onClick={()=>onChange(id)} className={'flex-1 rounded-lg px-2 py-2 text-xs font-semibold disabled:opacity-40 '+(mode===id?'bg-indigo-100 text-indigo-800':'text-slate-600 hover:bg-slate-100')}>{label}</button>)}
    <button type="button" aria-label="Close expressions" onClick={onClose} className="shrink-0 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">×</button>
  </div>;
}
