// Caller must supply already-authorized recipients.
export function createForwardingQueues({maxRecipients=100,maxPackets=64}={}){
 if(!Number.isInteger(maxRecipients)||maxRecipients<1||maxRecipients>1000||!Number.isInteger(maxPackets)||maxPackets<1||maxPackets>256)throw Error('Invalid forwarding limits');
 const queues=new Map();let last=-Infinity,dropped=0;
 function advance(now){if(!Number.isFinite(now)||now<last)throw Error('Nonmonotonic clock');last=now;}
 function add(id){if(typeof id!=='string'||!id.length||id.length>128||queues.has(id)||queues.size>=maxRecipients)return false;queues.set(id,[]);return true;}
 function remove(id){return queues.delete(id);}
 function expire(q,now){for(let i=q.length-1;i>=0;i--)if(q[i].until<=now){q.splice(i,1);dropped++;}}
 function forward(ids,packet,kind,now,ttlMs=100){
  advance(now);if(!Array.isArray(ids)||ids.length>maxRecipients||!(packet instanceof Uint8Array)||!packet.length||packet.length>1200||!['audio','video'].includes(kind)||!Number.isInteger(ttlMs)||ttlMs<1||ttlMs>1000)return 0;
  let accepted=0;
  for(const id of new Set(ids)){const q=queues.get(id);if(!q)continue;expire(q,now);if(q.length>=maxPackets){const i=q.findIndex(p=>p.kind==='video');if(kind==='audio'&&i>=0){q.splice(i,1);dropped++;}else{dropped++;continue;}}q.push({packet:packet.slice(),kind,until:now+ttlMs});accepted++;}
  return accepted;
 }
 function drain(id,now){advance(now);const q=queues.get(id);if(!q)return [];expire(q,now);const out=q.splice(0);return [...out.filter(p=>p.kind==='audio'),...out.filter(p=>p.kind==='video')];}
 return {add,remove,forward,drain,report:()=>({recipients:queues.size,queued:[...queues.values()].reduce((n,q)=>n+q.length,0),dropped})};
}
