// Resolve a currently available real direct-chat member, never a stale or group placeholder.
export function chatCallRecipient(selected,users,selfId){
 if(!selected||selected.members||!Array.isArray(users))return null;
 const id=Number(selected.id);
 if(!Number.isSafeInteger(id)||id<=0||id===Number(selfId))return null;
 const member=users.find(u=>Number(u.id)===id&&u.active!==false);
 return member?{...member,id}:null;
}
function titleFor(name){
 const suffix=typeof name==='string'?name.trim().replace(/[\r\n\u0000]/g,' '):'';
 const prefix=suffix?'Meeting with ':'Meeting';
 let title=prefix;
 for(const char of suffix){if(new TextEncoder().encode(title+char).length>160)break;title+=char;}
 return title;
}
export function chatMeetingDraft(peer,now=new Date()){
 if(!peer||peer.members||peer.active===false||!Number.isSafeInteger(peer.id)||peer.id<=0||!Number.isFinite(now.getTime()))return null;
 const when=new Date(now);when.setHours(when.getHours()+1,0,0,0);
 const pad=n=>String(n).padStart(2,'0');
 const address=typeof peer.email==='string'?peer.email.trim():'';
 const attendeeText=address.length<=254&&/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(address)?address:'';
 return {event:{title:titleFor(peer.name),date:when.getFullYear()+'-'+pad(when.getMonth()+1)+'-'+pad(when.getDate()),time:pad(when.getHours())+':00',duration:60,type:'work',createMeeting:true},attendeeText};
}
