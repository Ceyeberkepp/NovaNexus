import {createStreamRegistry} from './nime-stream-registry.mjs';
// Offline room simulation; authenticated identities are a caller precondition.
export function createRoomRoutingLab(){
 const registry=createStreamRegistry(),endpoints=new Map();
 function join(id,onPacket){if(typeof onPacket!=='function'||!registry.join(id))return false;endpoints.set(id,onPacket);return true;}
 function leave(id){endpoints.delete(id);return registry.leave(id);}
 function route(owner,stream,packet){
  if(!(packet instanceof Uint8Array)||!packet.length||packet.length>1200)return {delivered:0,failed:0};
  let delivered=0,failed=0;
  for(const id of registry.recipients(owner,stream)){try{const fn=endpoints.get(id);if(!fn)continue;fn(packet.slice());delivered++;}catch{failed++;}}
  return {delivered,failed};
 }
 return {join,leave,publish:registry.publish,subscribe:registry.subscribe,route,report:registry.report};
}
