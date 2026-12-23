import test from 'node:test';
import assert from 'node:assert/strict';
import {createReplayWindow} from './nime-replay-window.mjs';
test('accepts authenticated out of order sequences once',()=>{
 const w=createReplayWindow({size:32});assert.ok(w.accept(100));assert.ok(w.accept(98));assert.equal(w.accept(98),false);assert.equal(w.accept(68),false);assert.ok(w.accept(69));
});
test('eligibility does not mutate state and memory is bounded',()=>{
 const w=createReplayWindow({size:32});assert.ok(w.eligible(1000));assert.equal(w.report().highest,-1);for(let i=0;i<100;i++)assert.ok(w.accept(i));assert.equal(w.report().remembered,32);assert.equal(w.accept(-1),false);assert.equal(w.accept(2**32),false);
});
