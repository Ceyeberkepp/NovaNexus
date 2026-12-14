import React,{useEffect,useRef,useId} from 'react';
import {createPortal} from 'react-dom';
import {Calendar,X} from 'lucide-react';
import './calendar-event-dialog.css';

export default function CalendarEventDialog({title,busy,onClose,children}){
 const ref=useRef(null),heading=useId(),closeRef=useRef(onClose),busyRef=useRef(busy);
 closeRef.current=onClose;busyRef.current=busy;
 useEffect(()=>{
  const previous=document.activeElement;
  const dialog=ref.current;
  if(!dialog)return;
  (dialog.querySelector('[data-calendar-title]')||dialog).focus();
  const keydown=e=>{
   if(e.key==='Escape'){e.preventDefault();if(!busyRef.current)closeRef.current();return;}
   if(e.key!=='Tab')return;
   const controls=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')].filter(el=>el.getClientRects().length>0);
   if(!controls.length){e.preventDefault();return;}
   const first=controls[0],last=controls[controls.length-1];
   if(e.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){e.preventDefault();first.focus();}
  };
  document.addEventListener('keydown',keydown);
  return()=>{document.removeEventListener('keydown',keydown);if(previous?.isConnected)previous.focus();};
 },[]);
 return createPortal(<div className="calendar-event-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1} className="calendar-event-dialog">
   <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-5 py-4 sm:px-7">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Calendar size={21}/></div>
    <h2 id={heading} className="flex-1 text-lg font-semibold text-slate-900">{title}</h2>
    <button type="button" aria-label="Close calendar event" disabled={busy} onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button>
   </header>
   {children}
  </div>
 </div>,document.body);
}
