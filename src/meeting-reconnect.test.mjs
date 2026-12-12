import assert from 'node:assert/strict';
import {mayStartJoin,acceptJoinResponse,recoveryDelayMs,recoveryTransportPolicy,meetingTransportPolicy} from './meeting-reconnect.mjs';
assert.equal(mayStartJoin({active:true,inFlight:false}),true);
assert.equal(mayStartJoin({active:true,inFlight:true}),false);
assert.equal(mayStartJoin({active:false,inFlight:false}),false);
assert.equal(acceptJoinResponse({active:true,requestEpoch:3,currentEpoch:3}),true);
assert.equal(acceptJoinResponse({active:true,requestEpoch:2,currentEpoch:3}),false);
assert.equal(acceptJoinResponse({active:false,requestEpoch:3,currentEpoch:3}),false);
assert.equal(recoveryDelayMs(1),2500);
assert.equal(recoveryDelayMs(2),5000);
assert.equal(recoveryDelayMs(100),5000);
console.log('Meeting reconnect single-flight, stale-token and backoff tests passed.');

assert.equal(recoveryTransportPolicy(0),'all');
assert.equal(recoveryTransportPolicy(1),'relay');
assert.equal(recoveryTransportPolicy(2),'all');
assert.equal(recoveryTransportPolicy(undefined),'all');

assert.equal(meetingTransportPolicy('relay',0),'relay');
assert.equal(meetingTransportPolicy('relay',1),'all');
assert.equal(meetingTransportPolicy('relay',2),'all');
assert.equal(meetingTransportPolicy('auto',0),'all');
assert.equal(meetingTransportPolicy('auto',1),'relay');
assert.equal(meetingTransportPolicy('auto',2),'all');
assert.equal(meetingTransportPolicy('invalid',0),'all');

for(const attempt of [0,1,2,3])assert.equal(meetingTransportPolicy('relay-only',attempt),'relay');
