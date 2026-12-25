import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutCalendarDay} from './calendar-overlap.mjs';
const meeting=(id,time,duration)=>({id,time,duration});
test('simultaneous and chained overlaps use distinct lanes with a common width',()=>{
 const meetings=[meeting(3,'10:00',60),meeting(1,'09:00',60),meeting(2,'09:30',60)];
 const out=layoutCalendarDay(meetings);
 assert.deepEqual(out.map(x=>[x.event.id,x.column,x.columns]),[[1,0,2],[2,1,2],[3,0,2]]);
 assert.deepEqual(meetings.map(x=>x.id),[3,1,2]);
});
test('three simultaneous events remain independently accessible',()=>{
 const out=layoutCalendarDay([meeting(1,'09:00',60),meeting(2,'09:00',30),meeting(3,'09:00',15)]);
 assert.deepEqual(out.map(x=>[x.column,x.columns]),[[0,3],[1,3],[2,3]]);
});
test('adjacent events and separate clusters retain full width',()=>{
 const out=layoutCalendarDay([meeting(1,'08:00',30),meeting(2,'08:30',30),meeting(3,'16:00',60)]);
 assert.deepEqual(out.map(x=>[x.column,x.columns]),[[0,1],[0,1],[0,1]]);
});
test('midnight boundaries are clamped and malformed records cannot affect layout',()=>{
 const out=layoutCalendarDay([meeting(1,'23:45:00',90),meeting(2,'24:00',60),meeting(3,'09:70',60),meeting(4,'10:00',0)]);
 assert.equal(out.length,1);assert.equal(out[0].start,1425);assert.equal(out[0].end,1440);
});
