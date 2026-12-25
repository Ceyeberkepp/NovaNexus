// Allocate each connected group of overlapping events to separate columns.
// A meeting that ends exactly when another starts does not overlap.
export function layoutCalendarDay(events){
 const items=events.flatMap(event=>{
  const time=/^(\d{2}):(\d{2})(?::\d{2})?$/.exec(event.time||'');
  const duration=Number(event.duration);
  if(!time||Number(time[1])>23||Number(time[2])>59||!Number.isFinite(duration)||duration<=0)return [];
  const start=Number(time[1])*60+Number(time[2]),end=Math.min(1440,start+duration);
  return [{event,start,end}];
 }).sort((a,b)=>a.start-b.start||b.end-a.end);
 const result=[];
 let group=[],lanes=[],groupEnd=-1;
 function flush(){
  const columns=lanes.length;
  for(const item of group)result.push({...item,columns});
  group=[];lanes=[];groupEnd=-1;
 }
 for(const item of items){
  if(item.start>=groupEnd&&group.length)flush();
  let column=lanes.findIndex(end=>end<=item.start);
  if(column<0)column=lanes.length;
  lanes[column]=item.end;
  group.push({...item,column});
  groupEnd=Math.max(groupEnd,item.end);
 }
 if(group.length)flush();
 return result;
}
