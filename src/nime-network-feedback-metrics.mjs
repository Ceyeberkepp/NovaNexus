export function createTransportMetrics({maxPending=512,timeoutMs=1000}={}){
 if(!Number.isInteger(maxPending)||maxPending<1||maxPending>4096||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('Invalid metrics limits');
 const pending=new Map();let last=-Infinity,highest=-1,bytes=0,sent=0,acked=0,expired=0,ackedBytes=0,rtt=null;
 function advance(now){if(!Number.isFinite(now)||now<last)throw Error('Nonmonotonic clock');last=now;for(const [n,p] of pending)if(now-p.at>=timeoutMs){bytes-=p.bytes;pending.delete(n);expired++;}}
 function record(sequence,size,now){advance(now);if(!Number.isInteger(sequence)||sequence<=highest||sequence>0xffffffff||!Number.isInteger(size)||size<1||size>1200||pending.size>=maxPending)return false;highest=sequence;pending.set(sequence,{at:now,bytes:size});bytes+=size;sent++;return true;}
 function acknowledge(sequence,now){advance(now);const p=pending.get(sequence);if(!p)return false;pending.delete(sequence);bytes-=p.bytes;acked++;ackedBytes+=p.bytes;const sample=now-p.at;rtt=rtt===null?sample:rtt*.875+sample*.125;return true;}
 return {record,acknowledge,advance,report:()=>({sent,acked,expired,ackedBytes,inFlightBytes:bytes,pending:pending.size,smoothedRttMs:rtt,expiredFraction:acked+expired?expired/(acked+expired):null})};
}
