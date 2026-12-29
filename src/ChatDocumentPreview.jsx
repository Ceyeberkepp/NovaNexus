import React,{useEffect,useRef,useState} from 'react';
export default function ChatDocumentPreview({attachment}){
 const [open,setOpen]=useState(false),[data,setData]=useState(null),[error,setError]=useState('');
 const controller=useRef(null);
 const ext=String(attachment?.name||'').toLowerCase().split('.').at(-1);
 const url=String(attachment?.url||'');
 const supported=['txt','md','log','csv','docx','xlsx'].includes(ext)&&(/^\/api\/messages\/attachment\?id=\d+$/.test(url)||/^\/api\/collaboration\/groups\/attachment\?group=\d+&id=\d+$/.test(url));
 useEffect(()=>{setOpen(false);setData(null);setError('');return()=>controller.current?.abort()},[url]);
 async function toggle(){
  if(open){controller.current?.abort();setOpen(false);setData(null);setError('');return}
  setOpen(true);setData(null);setError('');
  const c=new AbortController();controller.current?.abort();controller.current=c;
  try{
   const r=await fetch(url+'&document=1',{credentials:'same-origin',cache:'no-store',signal:c.signal});
   if(!r.ok)throw Error('Preview unavailable. Download the original file.');
   const result=await r.json();
   if(!['text','table'].includes(result.kind))throw Error('Preview unavailable.');
   if(!c.signal.aborted)setData(result);
  }catch(e){if(!c.signal.aborted)setError(e.message)}
 }
 if(!supported)return null;
 return <div className="my-1 text-left">
  <button type="button" aria-expanded={open} onClick={toggle} className="rounded-md border border-current px-2 py-1 text-xs font-semibold">{open?'Close preview':'Preview document'}</button>
  {open&&<section aria-label="Read-only document preview" className="mt-2 min-w-0 max-w-full rounded-lg border border-slate-200 bg-white p-2 text-slate-900">
   {error?<p role="alert" className="text-xs text-rose-700">{error}</p>:!data?<p role="status" className="text-xs">Loading preview…</p>:<>
    <p className="mb-2 text-xs text-slate-600">{ext==='xlsx'?'Worksheet cell values (one worksheet) · ':''}Read-only content preview{data.sheet?' · '+data.sheet:''}{data.truncated?' · Limited preview':''}</p>
    <div className="max-h-72 overflow-auto overscroll-contain">
     {data.kind==='text'?<pre className="whitespace-pre-wrap break-words text-xs font-sans">{data.text}</pre>:<table className="w-full border-collapse text-xs"><tbody>{data.rows?.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j} className="border border-slate-200 px-2 py-1 whitespace-pre-wrap break-words">{cell}</td>)}</tr>)}</tbody></table>}
    </div>
   </>}
  </section>}
 </div>;
}
