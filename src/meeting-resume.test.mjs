import test from 'node:test';
import assert from 'node:assert/strict';
import {saveMeetingResume,readMeetingResume,clearMeetingResume} from './meeting-resume.mjs';
function storage(){const map=new Map();return {setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k),map};}
test('resume only same signed-in account and URL, never store credentials',()=>{
 const s=storage();
 assert.equal(saveMeetingResume(s,{room:'12345678',userId:7,audioOnly:true,callId:12,password:'private',token:'private',now:10}),true);
 assert.equal([...s.map.values()][0].includes('private'),false);
 assert.deepEqual(readMeetingResume(s,{room:'12345678',userId:7,now:11}),{autoJoin:true,resume:true,hostStart:false,audioOnly:true,callId:12});
 assert.equal(readMeetingResume(s,{room:'12345678',userId:8,now:11}),null);
 assert.equal(readMeetingResume(s,{room:'87654321',userId:7,now:11}),null);
 assert.equal(readMeetingResume(s,{room:'12345678',userId:7,now:9}),null);
 assert.equal(readMeetingResume(s,{room:'12345678',userId:7,now:10+9*60*60*1000}),null);
 clearMeetingResume(s);assert.equal(readMeetingResume(s,{room:'12345678',userId:7,now:11}),null);
});
test('storage failures and guest markers fail closed',()=>{
 const s=storage();assert.equal(saveMeetingResume(s,{room:'12345678',userId:null}),false);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};
 assert.equal(readMeetingResume(blocked,{room:'12345678',userId:1}),null);
 assert.equal(saveMeetingResume(blocked,{room:'12345678',userId:1}),false);
 assert.doesNotThrow(()=>clearMeetingResume(blocked));
});
