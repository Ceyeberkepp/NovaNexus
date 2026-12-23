// Budget calculation for future negotiated wire-format versions.
export function calculateDatagramBudget({pathLimit=1200,headerBytes=28,securityOverhead=20,outerOverhead=0}={}){
 if(![pathLimit,headerBytes,securityOverhead,outerOverhead].every(n=>Number.isInteger(n)&&n>=0)||pathLimit<256||pathLimit>65535||headerBytes<1)throw Error('Invalid datagram budget');
 const plaintextLimit=pathLimit-securityOverhead-outerOverhead;
 const payloadLimit=plaintextLimit-headerBytes;
 if(payloadLimit<1)throw Error('No media payload capacity');
 return {pathLimit,plaintextLimit,payloadLimit,headerBytes,securityOverhead,outerOverhead};
}
export function fitsDatagram(plaintextBytes,budget){
 return Number.isInteger(plaintextBytes)&&plaintextBytes>0&&plaintextBytes<=budget.plaintextLimit;
}
