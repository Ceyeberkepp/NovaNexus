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

 
// Only a failed Android startup in automatic mode gets the final, bounded
// separate-connection trial. Never override explicit settings or a call that
// has already established media. Keep the normal first attempt unchanged.
export function startupPeerConnectionMode({mode='auto',route='auto',userAgent='',attempt=0,hasConnected=false}={}){
 if(mode!=='auto'||route!=='auto'||hasConnected||attempt!==2||!/Android/i.test(userAgent))return mode;
 return 'separate';
}
