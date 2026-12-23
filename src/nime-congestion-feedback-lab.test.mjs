import test from 'node:test';
import assert from 'node:assert/strict';
import {createCongestionFeedbackLab} from './nime-congestion-feedback-lab.mjs';

test('acknowledgements reopen window and update real RTT samples',()=>{
 const s=createCongestionFeedbackLab({windowOptions:{initialBytes:2400,minBytes:1200,maxBytes:4800}});
 assert.equal(s.send(0,1200,0),true);
 assert.equal(s.send(1,1200,0),true);
 assert.equal(s.send(2,1200,0),false);
 assert.equal(s.acknowledge(0,20),true);
 assert.equal(s.acknowledge(0,20),false);
 assert.equal(s.send(2,1200,21),true);
 const r=s.report();
 assert.equal(r.metrics.smoothedRttMs,20);
 assert.equal(r.metrics.inFlightBytes,r.window.inFlightBytes);
 assert.ok(r.window.windowBytes>2400);
});
test('timeouts reduce window, release pending bytes and reject late ACKs',()=>{
 const s=createCongestionFeedbackLab({timeoutMs:100,maxPending:2});
 assert.equal(s.send(0,1200,0),true);
 assert.equal(s.send(1,1200,10),true);
 assert.equal(s.send(2,1200,20),false);
 s.advance(100);
 assert.equal(s.acknowledge(0,100),false);
 assert.equal(s.send(2,1200,100),true);
 s.advance(200);
 const r=s.report();
 assert.ok(r.window.windowBytes<12000);
 assert.equal(r.window.inFlightBytes,0);
 assert.equal(r.metrics.inFlightBytes,0);
 assert.equal(r.metrics.expired,3);
 assert.throws(()=>s.advance(199),/clock/i);
});
