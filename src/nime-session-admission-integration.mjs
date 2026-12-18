import {evaluateRoomAdmission} from './nime-room-admission.mjs';
import {createSessionLifecycle} from './nime-session-lifecycle.mjs';
// Offline admission adapter. Claims MUST be verified before calling.
export function openAdmittedSession({claims,roomId,nowSeconds,nowMs,packetLimit}={}){
 if(!Number.isFinite(nowMs)||nowMs<0)return {allowed:false,reason:'invalid-clock'};
 const admission=evaluateRoomAdmission({claims,roomId,nowSeconds});
 if(!admission.allowed)return admission;
 const lifetimeMs=Math.min(600000,(admission.expiresAt-nowSeconds)*1000);
 if(lifetimeMs<1000)return {allowed:false,reason:'expired'};
 const lifecycle=createSessionLifecycle({lifetimeMs,packetLimit});
 if(!lifecycle.activate({authorized:true,keyEpoch:0,now:nowMs}))return {allowed:false,reason:'activation'};
 return {...admission,session:lifecycle};
}
