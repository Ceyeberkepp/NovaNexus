import React,{useEffect,useRef,useState} from 'react';
import {previewSlides,movePreviewSlide} from './presentation-preview.mjs';
export default function ChatDocumentPreview({attachment}){
 const [open,setOpen]=useState(false),[data,setData]=useState(null),[error,setError]=useState('');
 const [slide,setSlide]=useState(0);
 const controller=useRef(null);
 const ext=String(attachment?.name||'').toLowerCase().split('.').at(-1);
 const url=String(attachment?.url||'');
 const supported=['txt','md','log','csv','docx','xlsx','pptx'].includes(ext)&&(/^\/api\/messages\/attachment\?id=\d+$/.test(url)||/^\/api\/collaboration\/groups\/attachment\?group=\d+&id=\d+$/.test(url));
 useEffect(()=>{setOpen(false);setData(null);setError('');setSlide(0);return()=>controller.current?.abort()},[url]);
 function toggle(){
  if(open){controller.current?.abort();setOpen(false);setData(null);setError('');return}
  setSlide(0);setOpen(true);void loadSheet(0);
 }
 async function loadSheet(index){
  setData(null);setError('');
  const c=new AbortController();controller.current?.abort();controller.current=c;
  try{
   const r=await fetch(url+'&document=1'+(ext==='xlsx'?'&sheet='+encodeURIComponent(index):''),{credentials:'same-origin',cache:'no-store',signal:c.signal});
   if(!r.ok)throw Error('Preview unavailable. Download the original file.');
   const result=await r.json();
   if(!['text','table'].includes(result.kind))throw Error('Preview unavailable.');
   if(ext==='xlsx'&&(!Array.isArray(result.sheets)||!result.sheets.length||result.sheets.length>100||result.sheets.some(s=>typeof s!=='string')||result.sheetIndex!==index||index>=result.sheets.length))throw Error('Worksheet unavailable.');
   if(ext==='pptx'&&!previewSlides(result))throw Error('Slide preview unavailable. Download the original file.');
   if(!c.signal.aborted)setData(result);
  }catch(e){if(!c.signal.aborted)setError(e.message)}
 }
 if(!supported)return null;
 const slides=ext==='pptx'?previewSlides(data):null;
 return <div className="my-1 text-left">
  <button type="button" aria-expanded={open} onClick={toggle} className="rounded-md border border-current px-2 py-1 text-xs font-semibold">{open?'Close preview':'Preview document'}</button>
  {open&&<section aria-label="Read-only document preview" className="mt-2 min-w-0 max-w-full rounded-lg border border-slate-200 bg-white p-2 text-slate-900">
   {error?<p role="alert" className="text-xs text-rose-700">{error}</p>:!data?<p role="status" className="text-xs">Loading preview…</p>:<>
    <p className="mb-2 text-xs text-slate-600">{ext==='xlsx'?'Worksheet cell values · ':ext==='pptx'?'Slide text · ':''}Read-only content preview{data.sheet?' · '+data.sheet:''}{data.truncated?' · Limited preview':''}</p>
    {ext==='xlsx'&&data.sheets.length>1&&<label className="block mb-2 text-xs">Worksheet <select aria-label="Preview worksheet" value={data.sheetIndex} onChange={e=>void loadSheet(Number(e.target.value))} className="ml-1 max-w-full rounded border border-slate-300 bg-white p-1">{data.sheets.map((sheet,i)=><option key={i} value={i}>{sheet}</option>)}</select></label>}
    {slides?<div className="min-w-0 space-y-2">
     <div aria-label="Slide navigation" className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <button type="button" aria-label="Previous slide" disabled={slide===0} onClick={()=>setSlide(i=>movePreviewSlide(i,-1,slides.length))} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button>
      <span role="status">Slide {slide+1} of {slides.length}{data.truncated?' previewed':''}</span>
      <button type="button" aria-label="Next slide" disabled={slide===slides.length-1} onClick={()=>setSlide(i=>movePreviewSlide(i,1,slides.length))} className="rounded border px-2 py-1 disabled:opacity-40">Next</button>
     </div>
     <div className="max-h-72 min-h-24 min-w-0 overflow-auto overscroll-contain rounded-md border border-slate-200 bg-slate-50 p-3">
      {slides[slide]?<p className="whitespace-pre-wrap break-words text-sm">{slides[slide]}</p>:<p className="text-xs text-slate-500">No readable text on this slide.</p>}
     </div>
     <p className="text-xs text-slate-500">Text only. Download the original for images and formatting.</p>
    </div>:<div className="max-h-72 overflow-auto overscroll-contain">
     {data.kind==='text'?<pre className="whitespace-pre-wrap break-words text-xs font-sans">{data.text}</pre>:<table className="w-full border-collapse text-xs"><tbody>{data.rows?.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j} className="border border-slate-200 px-2 py-1 whitespace-pre-wrap break-words">{cell}</td>)}</tr>)}</tbody></table>}
    </div>}
   </>}
  </section>}
 </div>;
}
