import test from 'node:test';
import assert from 'node:assert/strict';
import {collectUplinkCounters,measureUplink,classifyUplink} from './nime-uplink.mjs';
const stream=(id,bytes,timestamp,extra={})=>({id,type:'outbound-rtp',kind:'video',bytesSent:bytes,timestamp,framesEncoded:bytes/1000,...extra});
test('NIME measures active video streams, not audio or disabled layers',()=>{
 const a=collectUplinkCounters([stream('a',1000,1000),stream('b',2000,1000),stream('c',1000,1000,{active:false})]);
 const b=collectUplinkCounters([stream('a',51000,2000,{qualityLimitationReason:'bandwidth'}),stream('b',52000,2000),stream('x',1000000,2000,{kind:'audio'})]);
 const m=measureUplink(a,b);assert.equal(m.bitrate,800000);assert.equal(classifyUplink(m,5000000),'bandwidth-limited');
});
test('reset or changed streams never manufacture bandwidth measurements',()=>{
 const a=collectUplinkCounters([stream('a',1000,1000)]);
 assert.equal(measureUplink(a,collectUplinkCounters([stream('b',2000,2000)])),null);
 assert.equal(measureUplink(a,collectUplinkCounters([stream('a',0,2000)])),null);
 assert.equal(measureUplink(a,collectUplinkCounters([stream('a',2000,20000)])),null);
 assert.equal(classifyUplink(null,100),'measuring');
 assert.equal(classifyUplink({bitrate:500000,frames:30},200000),'low-estimate-only');
});
