import test from 'node:test';
import assert from 'node:assert/strict';
import {speechCounters,speechInterval,speechHealthStep} from './audio-connection-health.mjs';
const row=(t,received,lost,concealed,total,extra={})=>({type:'inbound-rtp',kind:'audio',id:'a',timestamp:t,packetsReceived:received,packetsLost:lost,concealedSamples:concealed,totalSamplesReceived:total,jitter:.025,...extra});
const counters=(...rows)=>speechCounters(new Map(rows.map((r,i)=>[i,r])));
test('interval loss, concealment and jitter use matching active audio streams',()=>{
 const a=counters(row(1000,100,2,10,10000),row(1000,999,0,0,99999,{id:'video',kind:'video'}));
 const b=counters(row(4000,190,12,1010,20000));
 assert.deepEqual(speechInterval(a,b),{loss:.1,concealment:.1,jitterMs:25});
});
test('missing, replaced, stale, idle and reset samples do not claim healthy audio',()=>{
 const a=counters(row(1000,100,2,10,10000));
 for(const b of [counters(),counters(row(4000,101,2,10,10005)),counters(row(4000,1,0,0,2)),counters(row(4000,190,12,1010,20000,{id:'b'})),counters(row(14000,190,12,1010,20000))]){
  assert.equal(speechInterval(a,b),null);
 }
 assert.equal(speechHealthStep({status:'stable'},[null]).status,'unknown');
});
test('sustained distortion triggers warning and three valid clean samples clear it',()=>{
 const bad={loss:.1,concealment:null,jitterMs:null};
 const good={loss:.01,concealment:.01,jitterMs:20};
 let s=speechHealthStep(null,[bad,good]);assert.equal(s.status,'checking');
 s=speechHealthStep(s,[bad]);assert.equal(s.status,'degraded');
 s=speechHealthStep(s,[good]);assert.equal(s.status,'degraded');
 s=speechHealthStep(s,[good]);assert.equal(s.status,'degraded');
 s=speechHealthStep(s,[good]);assert.equal(s.status,'stable');
});
test('one missing measurement cannot be interpreted as zero loss',()=>{
 const a=counters(row(1000,100,undefined,10,10000)),b=counters(row(4000,200,undefined,210,20000));
 assert.deepEqual(speechInterval(a,b),{loss:null,concealment:.02,jitterMs:25});
});
