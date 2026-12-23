import {createStreamRegistry} from './nime-stream-registry.mjs';
import {createForwardingQueues} from './nime-media-route-queue.mjs';
// Per-room offline integration. The caller must authenticate identities.
export function createRoomForwarder({maxParticipants=100,maxPackets=64}={}){
 const registry=createStreamRegistry({maxParticipants}),queues=createForwardingQueues({maxRecipients:maxParticipants,maxPackets});
 const owners=new Map();
 function join(id){if(!registry.join(id))return false;if(!queues.add(id)){registry.leave(id);return false;}return true;}
 function leave(id){if(!registry.leave(id))return false;queues.remove(id);for(const [stream,s] of owners)if(s.owner===id)owners.delete(stream);return true;}
 function publish(owner,id,kind){if(!registry.publish(owner,id,kind))return false;owners.set(id,{owner,kind});return true;}
 function unpublish(owner,id){if(!registry.unpublish(owner,id))return false;owners.delete(id);return true;}
 function forward(owner,id,packet,now){const s=owners.get(id);if(!s||s.owner!==owner)return 0;return queues.forward(registry.recipients(owner,id),packet,s.kind==='audio'?'audio':'video',now);}
 return {join,leave,publish,unpublish,subscribe:registry.subscribe,forward,drain:queues.drain,report:()=>({registry:registry.report(),queues:queues.report()})};
}
