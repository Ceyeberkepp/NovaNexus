// Only application-owned inline profile pictures and numeric workspace user identities.
export function profileImage(value){
 return typeof value==='string'&&value.length<=60000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
}
export function avatarInitials(name){
 return String(name||'').trim().split(/\s+/u).filter(Boolean).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase()||'?';
}
export function workspaceParticipantIds(participants,localId){
 return [...new Set(participants.map(p=>String(p.identity||'')).filter(id=>/^[1-9][0-9]{0,15}$/.test(id)&&id!==String(localId||'')))].sort();
}
