import test from 'node:test';
import assert from 'node:assert/strict';
import {codecCounters,codecWorkload,codecPressure} from './nime-codec.mjs';
const row=(frames,time,timestamp,extra={})=>({id:'v',type:'outbound-rtp',kind:'video',codecId:'h264',framesEncoded:frames,totalEncodeTime:time,timestamp,...extra});
test('measures codec cost over matching counter intervals',()=>{
 const a=codecCounters([row(100,1,1000)],true);
 const b=codecCounters([row(160,2.8,3000)],true);
 const [m]=codecWorkload(a,b);
 assert.equal(m.fps,30);assert.ok(Math.abs(m.msPerFrame-30)<1e-8);assert.equal(codecPressure([m]),'high processing workload');
});
test('rejects missing counters, replacement codecs and resets',()=>{
 const a=codecCounters([row(100,1,1000)],true);
 for(const b of [row(10,.1,2000),row(130,2,2000,{codecId:'vp8'}),row(130,undefined,2000),row(130,2,30000),row(130,2,2000,{active:false})])assert.deepEqual(codecWorkload(a,codecCounters([b],true)),[]);
 assert.equal(codecPressure([]),'unavailable');
});
