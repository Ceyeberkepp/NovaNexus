import test from 'node:test';
import assert from 'node:assert/strict';
import {chatCallRecipient,chatMeetingDraft} from './chat-meeting-actions.mjs';
const real={id:2,name:'Alex',email:'alex@example.test',active:true};
test('only active real direct-chat peers can be selected',()=>{
 assert.deepEqual(chatCallRecipient({id:'2',name:'stale'},[real],1),real);
 for(const selected of [{id:3},{id:1},{id:2,members:[2]},null])assert.equal(chatCallRecipient(selected,[real,{id:1}],1),null);
 assert.equal(chatCallRecipient({id:2},[{...real,active:false}],1),null);
});
test('schedule draft uses next local hour including midnight and carries the real attendee',()=>{
 const draft=chatMeetingDraft(real,new Date(2026,11,23,23,40));
 assert.deepEqual(draft,{event:{title:'Meeting with Alex',date:'2026-12-24',time:'00:00',duration:60,type:'work',createMeeting:true},attendeeText:'alex@example.test'});
});
test('invalid addresses never become additional invite recipients and names are byte bounded',()=>{
 const draft=chatMeetingDraft({...real,name:'界'.repeat(100),email:'a@example.test,b@example.test'},new Date(2026,11,23,10));
 assert.equal(draft.attendeeText,'');assert.ok(new TextEncoder().encode(draft.event.title).length<=160);
 assert.equal(chatMeetingDraft({...real,active:false}),null);
});
