import test from 'node:test';import assert from 'node:assert/strict';import {createSequenceFeedback} from './nime-sequence-feedback.mjs';
test('reorder grace avoids unnecessary feedback',()=>{const f=createSequenceFeedback();f.receive(10,0);f.receive(13,1);f.receive(11,10);assert.deepEqual(f.due(20),[]);assert.deepEqual(f.due(31),[12]);assert.deepEqual(f.due(61),[12]);assert.deepEqual(f.due(91),[]);});
test('large jump bounds state',()=>{const f=createSequenceFeedback();f.receive(1,0);f.receive(100000,1);assert.equal(f.report().missing,0);});
