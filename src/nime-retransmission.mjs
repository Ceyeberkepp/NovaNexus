// Offline recovery primitive. Cache already protected datagrams in a future
// secure transport; never re-encrypt with a previously used nonce.
export function createRetransmissionCache({maxPackets=512,maxBytes=1024*1024,ttlMs=500}={}){
 if(!Number.isInteger(maxPackets)||maxPackets<1||maxPackets>4096||!Number.isInteger(maxBytes)||maxBytes<1200||maxBytes>8*1024*1024||!Number.isInteger(ttlMs)||ttlMs<20||ttlMs>5000)throw Error('Invalid cache bounds');
 const packets=new Map();let bytes=0,last=-Infinity;
 function remove(k){const p=packets.get(k);if(p){bytes-=p.data.length;packets.delete(k);}}
 function expire(now){if(!Number.isFinite(now)||now<last)throw Error('Non-monotonic clock');last=now;for(const [k,p] of packets)if(p.until<=now)remove(k);}
 function store(seq,data,now){
  expire(now);if(!Number.isInteger(seq)||seq<0||seq>0xffffffff||!(data instanceof Uint8Array)||data.length<1||data.length>1200||packets.has(seq))return false;
  while(packets.size>=maxPackets||bytes+data.length>maxBytes)remove(packets.keys().next().value);
  packets.set(seq,{data:data.slice(),until:now+ttlMs,retries:0});bytes+=data.length;return true;
 }
 function recover(seq,now){expire(now);const p=packets.get(seq);if(!p||p.retries>=2)return null;p.retries++;return p.data.slice();}
 return {store,recover,expire,report:()=>({packets:packets.size,bytes})};
}
