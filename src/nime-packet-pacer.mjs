export function createPacketPacer({rateBps=1000000,maxQueue=128}={}){
 if(!Number.isFinite(rateBps)||rateBps<96000||rateBps>24000000||!Number.isInteger(maxQueue)||maxQueue<1||maxQueue>1024)throw Error('Invalid pacing limits');
 let tokens=0,last=null;const q=[];let dropped=0;
 function tick(now){if(!Number.isFinite(now)||(last!==null&&now<last))throw Error('Nonmonotonic clock');if(last!==null)tokens=Math.min(2400,tokens+(now-last)*rateBps/8000);last=now;for(let i=q.length-1;i>=0;i--)if(q[i].deadline<=now){q.splice(i,1);dropped++;}}
 function enqueue(data,kind,now,ttl=100){tick(now);if(!(data instanceof Uint8Array)||data.length<1||data.length>1200||!['audio','video'].includes(kind)||!Number.isFinite(ttl)||ttl<=0||ttl>1000)return false;if(q.length>=maxQueue){const i=q.findIndex(x=>x.kind==='video');if(kind==='audio'&&i>=0){q.splice(i,1);dropped++;}else{dropped++;return false;}}q.push({data:data.slice(),kind,deadline:now+ttl});return true;}
 function drain(now){tick(now);const out=[];while(q.length&&out.length<64){let i=q.findIndex(x=>x.kind==='audio');if(i<0)i=0;const p=q[i];if(p.data.length>tokens)break;tokens-=p.data.length;q.splice(i,1);out.push(p);}return out;}
 return {enqueue,drain,report:()=>({queued:q.length,dropped,tokens})};
}
