import test from 'node:test';import assert from 'node:assert/strict';import {runUdpLoopback} from './nime-udp-loopback-lab.mjs';
test('actual local UDP sockets deliver bounded datagrams',async()=>{const input=[new Uint8Array([1,2]),new Uint8Array([3,4,5])];const r=await runUdpLoopback(input);assert.equal(r.status,'complete');assert.deepEqual(r.received.map(x=>[...x]).sort(),input.map(x=>[...x]).sort());});
test('invalid payloads fail before opening sockets',async()=>{await assert.rejects(runUdpLoopback([new Uint8Array(1201)]));await assert.rejects(runUdpLoopback([]));});
