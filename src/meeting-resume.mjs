// Tab-local meeting intent only. Never persist a password, waiting credential,
// access token, or device state that could silently activate the camera/mic.
const KEY='novanexus.meeting.resume.v1';
const MAX_AGE=8*60*60*1000;
const roomValid=room=>typeof room==='string'&&/^[0-9]{8}$/.test(room);
const userValid=id=>Number.isSafeInteger(id)&&id>0;
export function saveMeetingResume(storage,{room,userId,audioOnly=false,callId=null,now=Date.now()}={}){
 if(!roomValid(room)||!userValid(userId)||!Number.isFinite(now))return false;
 try{storage.setItem(KEY,JSON.stringify({room,userId,audioOnly:audioOnly===true,callId:Number.isSafeInteger(Number(callId))&&Number(callId)>0?Number(callId):null,at:now}));return true;}catch{return false;}
}
export function readMeetingResume(storage,{room,userId,now=Date.now()}={}){
 if(!roomValid(room)||!userValid(userId)||!Number.isFinite(now))return null;
 try{
  const s=JSON.parse(storage.getItem(KEY)||'null');
  if(!s||s.room!==room||s.userId!==userId||!Number.isFinite(s.at)||s.at>now||now-s.at>MAX_AGE)return null;
  return {autoJoin:true,resume:true,hostStart:false,audioOnly:s.audioOnly===true,callId:Number.isSafeInteger(s.callId)&&s.callId>0?s.callId:null};
 }catch{return null;}
}
export function clearMeetingResume(storage){try{storage.removeItem(KEY);}catch{}}
