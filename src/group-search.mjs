export function groupSearchTerm(query,filesOnly=false){
 const text=typeof query==='string'?query.trim():'';
 const bytes=new TextEncoder().encode(text).length;
 return {text,valid:bytes<=100&&(bytes>=2||(filesOnly&&bytes===0))};
}
export function mergeGroupSearchPage(prior,data,before=0){
 if(!Array.isArray(data?.messages)||!Number.isSafeInteger(data.nextBefore)||data.nextBefore<0||
    (before>0&&data.nextBefore>0&&data.nextBefore>=before))throw Error('Invalid search response');
 const seen=new Set(),results=[];
 for(const item of [...(before?prior:[]),...data.messages]){
  if(!Number.isSafeInteger(item?.id)||item.id<=0)throw Error('Invalid search result');
  if(seen.has(item.id))continue;
  seen.add(item.id);results.push(item);
 }
 return {results,next:data.nextBefore};
}
