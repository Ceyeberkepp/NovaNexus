// Keep reconnection decisions deterministic and testable.
export function mayStartJoin({active=false,inFlight=false}={}) {
 return Boolean(active && !inFlight);
}
export function acceptJoinResponse({active=false,requestEpoch=0,currentEpoch=0}={}) {
 return Boolean(active && requestEpoch===currentEpoch);
}
export function recoveryDelayMs(attempt) {
 return 2500*Math.max(1,Math.min(2,Number(attempt)||1));
}

// Try a TURN-only candidate path once, then restore normal ICE selection.
export function recoveryTransportPolicy(attempt) {
 return attempt===1?'relay':'all';
}

// An explicit relay trial applies only to the initial connection. If it
// fails, do not waste a second attempt on the same unavailable relay.
export function meetingTransportPolicy(preference,attempt=0){
 if(preference==='relay-only')return 'relay';
 if(preference==='relay')return attempt===0?'relay':'all';
 return recoveryTransportPolicy(attempt);
}

// Keep the proven initial SDK mode. Only an automatic connection that has
// actually failed may move to a fresh, separate publisher/subscriber pair.
// Explicit user choices, including TURN-only, remain authoritative.
export function recoveryPeerConnectionMode(preference,attempt=0){
 if(preference==='separate')return 'separate';
 if(preference==='shared')return 'shared';
 return Number(attempt)>=2?'separate':'shared';
}
export function recoveryAttemptLimit(peerPreference,routePreference){
 return peerPreference!=='shared'&&peerPreference!=='separate'&&routePreference!=='relay-only'?3:2;
}
export function recoveryRoutePolicy({preference,attempt=0,peerPreference,normalPolicy='all'}={}){
 if(preference==='relay-only')return 'relay';
 if(Number(attempt)===3&&recoveryPeerConnectionMode(peerPreference,attempt)==='separate')return 'relay';
 return normalPolicy==='relay'?'relay':'all';
}
