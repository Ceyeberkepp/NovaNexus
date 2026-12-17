// One registry per room; caller must authenticate participant IDs.
export function createStreamRegistry({maxParticipants=100,maxStreams=300,maxSubscriptions=1000}={}){
 if(![maxParticipants,maxStreams,maxSubscriptions].every(n=>Number.isInteger(n)&&n>0&&n<=10000))throw Error('Invalid registry limits');
 const members=new Set(),streams=new Map();let total=0;
 const valid=id=>typeof id==='string'&&id.length>0&&id.length<=128;
 function join(id){if(!valid(id)||members.size>=maxParticipants||members.has(id))return false;members.add(id);return true;}
 function publish(owner,id,kind){if(!members.has(owner)||!valid(id)||streams.has(id)||streams.size>=maxStreams||!['audio','video','screen'].includes(kind))return false;streams.set(id,{owner,kind,subscribers:new Set()});return true;}
 function subscribe(member,id){const s=streams.get(id);if(!s||!members.has(member)||member===s.owner||s.subscribers.has(member)||total>=maxSubscriptions)return false;s.subscribers.add(member);total++;return true;}
 function unpublish(owner,id){const s=streams.get(id);if(!s||s.owner!==owner)return false;total-=s.subscribers.size;streams.delete(id);return true;}
 function leave(id){if(!members.delete(id))return false;for(const [key,s] of streams){if(s.owner===id)unpublish(id,key);else if(s.subscribers.delete(id))total--;}return true;}
 function recipients(owner,id){const s=streams.get(id);return s&&s.owner===owner&&members.has(owner)?[...s.subscribers]:[];}
 return {join,publish,subscribe,unpublish,leave,recipients,report:()=>({participants:members.size,streams:streams.size,subscriptions:total})};
}
