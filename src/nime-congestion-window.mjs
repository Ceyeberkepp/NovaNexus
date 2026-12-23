export function createCongestionWindow({initialBytes=12000,minBytes=2400,maxBytes=240000}={}){
 if(![initialBytes,minBytes,maxBytes].every(Number.isInteger)||minBytes<1200||initialBytes<minBytes||maxBytes<initialBytes||maxBytes>4000000)throw Error('Invalid congestion limits');
 const outstanding=new Map();let window=initialBytes,inFlight=0,highest=-1;
 function canSend(size){return Number.isInteger(size)&&size>0&&size<=1200&&inFlight+size<=window&&outstanding.size<4096;}
 function send(sequence,size){if(!Number.isInteger(sequence)||sequence<=highest||sequence>0xffffffff||!canSend(size))return false;highest=sequence;outstanding.set(sequence,size);inFlight+=size;return true;}
 function settle(sequence,lost){const size=outstanding.get(sequence);if(!size)return false;outstanding.delete(sequence);inFlight-=size;window=lost?Math.max(minBytes,Math.floor(window*.7)):Math.min(maxBytes,window+Math.max(1,Math.floor(1200*size/window)));return true;}
 return {canSend,send,ack:seq=>settle(seq,false),loss:seq=>settle(seq,true),report:()=>({windowBytes:window,inFlightBytes:inFlight,pending:outstanding.size})};
}
