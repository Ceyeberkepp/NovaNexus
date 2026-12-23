import test from 'node:test';
import assert from 'node:assert/strict';
import {groupSearchTerm,mergeGroupSearchPage} from './group-search.mjs';
test('validate UTF-8 byte bounds and allow empty file filter',()=>{
 assert.deepEqual(groupSearchTerm(' x '),{text:'x',valid:false});
 assert.equal(groupSearchTerm('é').valid,true);
 assert.equal(groupSearchTerm('😀'.repeat(26)).valid,false);
 assert.equal(groupSearchTerm('  ',true).valid,true);
});
test('deduplicate paginated results and preserve server order',()=>{
 const a={id:12},b={id:9},c={id:5};
 assert.deepEqual(mergeGroupSearchPage([a,b],{messages:[b,c],nextBefore:5},9),{results:[a,b,c],next:5});
 assert.deepEqual(mergeGroupSearchPage([a],{messages:[b],nextBefore:0}),{results:[b],next:0});
});
test('reject repeated or forward-moving cursors and malformed results',()=>{
 for(const nextBefore of [9,10,-1,1.2])assert.throws(()=>mergeGroupSearchPage([],{messages:[],nextBefore},9),/Invalid/);
 assert.throws(()=>mergeGroupSearchPage([],{messages:[{id:0}],nextBefore:0}),/Invalid/);
});
