import test from 'node:test';import assert from 'node:assert/strict';import {audioDistress,audioGuardStep} from './audio-congestion.mjs';
test('detect interval speech loss, not old cumulative loss',()=>{const a={x:{t:1000,received:100,lost:30}},b={x:{t:3000,received:190,lost:40}};assert.equal(audioDistress(a,b),true);assert.equal(audioDistress(b,{x:{t:5000,received:290,lost:40}}),false);});
test('missing feedback stays unknown',()=>assert.equal(audioDistress({},{}),null));
test('bounded relief expires despite missing stats',()=>{let s=audioGuardStep(null,true,1000);s=audioGuardStep(s,true,3000);assert.equal(s.until,23000);s=audioGuardStep(s,null,24000);assert.equal(s.until,0);assert.equal(audioGuardStep(s,true,26000).count,0);});
