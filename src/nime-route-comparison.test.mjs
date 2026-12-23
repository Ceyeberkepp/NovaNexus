import test from 'node:test';
import assert from 'node:assert/strict';
import {compareNimeRoutes} from './nime-route-comparison.mjs';
const run=(kind,at,rate,extra={})=>Array.from({length:8},(_,i)=>({kind,atMs:at+i*4000,measuredBps:rate,frames:120,profile:'720p-h264',pathKey:kind,protocol:'udp',rttMs:30,...extra}));
test('compares sustained matching direct and relay measured rates',()=>{
 const result=compareNimeRoutes([...run('direct',0,300000),...run('relay',40000,1500000)]);
 assert.equal(result.status,'observed-comparison');assert.equal(result.bitrateChange,4);
});
test('rejects missing measured bitrate, profile changes and stale comparisons',()=>{
 const direct=run('direct',0,300000);
 for(const relay of [run('relay',40000,null),run('relay',40000,1500000,{profile:'1080p'}),run('relay',200000,1500000),run('relay',40000,1500000,{frames:0})])assert.equal(compareNimeRoutes([...direct,...relay]).status,'insufficient-comparable-samples');
 assert.equal(compareNimeRoutes([...direct,...run('relay',40000,1500000).map((s,i)=>({...s,pathKey:'r'+i}))]).status,'insufficient-comparable-samples');
});
