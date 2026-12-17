export function createSessionLifecycle({lifetimeMs=600000,packetLimit=1000000}={}){
 if(!Number.isInteger(lifetimeMs)||lifetimeMs<1000||lifetimeMs>3600000||!Number.isInteger(packetLimit)||packetLimit<1||packetLimit>0xffffffff)throw Error('Invalid session limits');
 let state='new',epoch=-1,seq=0,expires=0,last=-Infinity;
 function clock(now){if(!Number.isFinite(now)||now<last)throw Error('Nonmonotonic clock');last=now;if(state==='active'&&now>=expires)state='expired';}
 function activate({authorized,keyEpoch,now}){clock(now);if(state!=='new'||authorized!==true||keyEpoch!==0)return false;epoch=0;expires=now+lifetimeMs;state='active';return true;}
 function next(now){clock(now);if(state!=='active'||seq>=packetLimit)return null;return {epoch,sequence:seq++};}
 function rotate({authorized,keyEpoch,now}){clock(now);if(state!=='active'||authorized!==true||!Number.isSafeInteger(keyEpoch)||keyEpoch!==epoch+1)return false;epoch=keyEpoch;seq=0;return true;}
 function close(){state='closed';}
 return {activate,next,rotate,close,report:()=>({state,epoch,remaining:state==='active'?packetLimit-seq:0})};
}
