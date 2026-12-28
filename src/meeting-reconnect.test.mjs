import assert from 'node:assert/strict';
import {mayStartJoin,acceptJoinResponse,recoveryDelayMs,recoveryTransportPolicy,meetingTransportPolicy,startupPeerConnectionMode,mayConfirmStableConnection} from './meeting-reconnect.mjs';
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

 
const android={userAgent:'Mozilla/5.0 (Linux; Android 14) Chrome/131',mode:'auto',route:'auto'};
assert.equal(startupPeerConnectionMode(android),'auto');
assert.equal(startupPeerConnectionMode({...android,attempt:1}),'auto');
assert.equal(startupPeerConnectionMode({...android,attempt:2}),'separate');
assert.equal(startupPeerConnectionMode({...android,attempt:3}),'auto');
assert.equal(startupPeerConnectionMode({...android,attempt:2,hasStableConnection:true}),'auto');
assert.equal(startupPeerConnectionMode({...android,attempt:2,mode:'shared'}),'shared');
assert.equal(startupPeerConnectionMode({...android,attempt:2,mode:'separate'}),'separate');
for(const route of ['relay','relay-only'])assert.equal(startupPeerConnectionMode({...android,attempt:2,route}),'auto');
for(const userAgent of ['iPhone','iPad','Chrome Windows','Safari MacIntel',''])assert.equal(startupPeerConnectionMode({...android,attempt:2,userAgent}),'auto');
console.log('Android startup compatibility retry and baseline isolation tests passed.');

// A transient onConnected event alone does not establish a stable session.
assert.equal(startupPeerConnectionMode({...android,attempt:2,hasStableConnection:false}),'separate');
assert.equal(startupPeerConnectionMode({...android,attempt:2,hasStableConnection:true}),'auto');
const stable={active:true,connected:true,activeToken:'current',token:'current'};
assert.equal(mayConfirmStableConnection(stable),true);
for(const change of [{active:false},{connected:false},{activeToken:'retired'},{token:''},{token:null,activeToken:null}])assert.equal(mayConfirmStableConnection({...stable,...change}),false);
console.log('Transient startup and retired-token stability tests passed.');
