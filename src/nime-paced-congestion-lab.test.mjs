import test from 'node:test';
import assert from 'node:assert/strict';
import {createPacedCongestionLab} from './nime-paced-congestion-lab.mjs';

test('bounds burst and replenishes credits only with elapsed monotonic time',()=>{
 const lab=createPacedCongestionLab({bytesPerSecond:1200,burstBytes:1200});
 assert.equal(lab.send(0,1200,0),true);
 assert.equal(lab.send(1,1200,0),false);
 assert.equal(lab.delayFor(1200,500),500);
 assert.equal(lab.send(1,1200,999),false);
 assert.equal(lab.send(1,1200,1000),true);
 assert.equal(lab.report().sentBytes,2400);
 assert.throws(()=>lab.advance(999),/clock/i);
});
test('window rejection preserves available pacing credits and ACK opens capacity',()=>{
 const lab=createPacedCongestionLab({bytesPerSecond:1200,burstBytes:3600,congestionOptions:{windowOptions:{initialBytes:1200,minBytes:1200,maxBytes:4800}}});
 assert.equal(lab.send(0,1200,0),true);
 assert.equal(lab.send(1,1200,0),false);
 assert.equal(lab.report().availableBytes,2400);
 assert.equal(lab.acknowledge(0,1),true);
 assert.equal(lab.send(1,1200,1),true);
 assert.equal(lab.report().windowBlocked,1);
 assert.equal(lab.report().metrics.inFlightBytes,lab.report().window.inFlightBytes);
});
test('long idle never accumulates more than burst budget and invalid inputs fail closed',()=>{
 const lab=createPacedCongestionLab({bytesPerSecond:2400,burstBytes:1200});
 assert.equal(lab.send(0,1200,0),true);
 lab.advance(60000);
 assert.equal(lab.report().availableBytes,1200);
 assert.equal(lab.send(-1,100,60000),false);
 assert.equal(lab.send(1,1201,60000),false);
 assert.equal(lab.report().availableBytes,1200);
 assert.throws(()=>createPacedCongestionLab({bytesPerSecond:0}),/limits/i);
});
