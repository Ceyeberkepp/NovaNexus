import test from 'node:test';
import assert from 'node:assert/strict';
import {countNewGroupMessages,isNearGroupLatest} from './group-conversation-scroll.mjs';
test('initial page and older history do not count as new',()=>{
 assert.equal(countNewGroupMessages([{id:5},{id:6}],0),0);
 assert.equal(countNewGroupMessages([{id:2},{id:3},{id:5}],5),0);
});
test('new message IDs are counted once, including numeric strings',()=>{
 assert.equal(countNewGroupMessages([{id:4},{id:8},{id:'8'},{id:10},{id:'bad'}],5),2);
 assert.equal(countNewGroupMessages([{id:8},{id:10}],10),0);
});
test('near-bottom uses actual viewport geometry',()=>{
 assert.equal(isNearGroupLatest({scrollHeight:1000,scrollTop:660,clientHeight:300}),true);
 assert.equal(isNearGroupLatest({scrollHeight:1000,scrollTop:600,clientHeight:300}),false);
 assert.equal(isNearGroupLatest({scrollHeight:200,scrollTop:0,clientHeight:300}),true);
});
