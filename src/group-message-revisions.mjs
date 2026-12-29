const revision=m=>Number.isSafeInteger(m?.revision)&&m.revision>=0?m.revision:0;
export function mergeGroupMessages(previous,incoming){
 const byID=new Map(previous.map(m=>[String(m.id),m]));
 for(const m of incoming){
  const k=String(m.id),old=byID.get(k);
  if(!old||revision(m)>=revision(old))byID.set(k,old?{...old,...m}:m);
 }
 return [...byID.values()].sort((a,b)=>Number(a.id)-Number(b.id));
}
// Edits only update loaded messages and never create new unread items.
export function applyGroupEdits(messages,edits){
 const byID=new Map(messages.map(m=>[String(m.id),m]));
 let changed=false;
 for(const e of edits){
  const key=String(e?.id),old=byID.get(key);
  if(!old||!Number.isSafeInteger(e?.revision)||e.revision<=revision(old)||typeof e.text!=='string'||!['normal','important','urgent'].includes(e.priority))continue;
  byID.set(key,{...old,text:e.text,priority:e.priority,revision:e.revision});changed=true;
 }
 return changed?[...byID.values()]:messages;
}
