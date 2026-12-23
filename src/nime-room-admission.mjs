// Only use claims from a trusted, cryptographically verified identity service.
export function evaluateRoomAdmission({claims,roomId,nowSeconds,audience='nime-media'}={}){
 const deny=reason=>({allowed:false,reason});
 if(!claims||typeof roomId!=='string'||!roomId.length||roomId.length>128||!Number.isSafeInteger(nowSeconds)||nowSeconds<0)return deny('invalid');
 if(claims.aud!==audience||claims.room!==roomId)return deny('scope');
 if(typeof claims.sub!=='string'||!claims.sub.length||claims.sub.length>128)return deny('identity');
 if(!Number.isSafeInteger(claims.exp)||!Number.isSafeInteger(claims.iat)||claims.iat>nowSeconds||claims.exp<=nowSeconds||claims.exp-claims.iat>3600)return deny('expired-or-invalid-lifetime');
 if(!['publisher','viewer'].includes(claims.role))return deny('role');
 return {allowed:true,participantId:claims.sub,canPublish:claims.role==='publisher',canSubscribe:true,expiresAt:claims.exp};
}
