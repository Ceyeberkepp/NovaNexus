import test from 'node:test';
import assert from 'node:assert/strict';
import {filterGroupDirectory,retainGroupSelection,validatedGroupId,selectConfirmedGroup,loadGroupDirectory,groupPaneVisibility} from './group-directory.mjs';
test('member search matches names and email across tokens without changing the roster',()=>{
 const users=[{id:11,name:'Devon Johnson',email:'devon@example.test'},{id:12,name:'Alex Lee',email:'alex@example.test'}];
 assert.deepEqual(filterGroupDirectory(users,' JOHNSON EXAMPLE ',['name','email']).map(x=>x.id),[11]);
 assert.equal(filterGroupDirectory(users,'', ['name','email']).length,2);
 assert.equal(users.length,2);
});
test('group filter includes descriptions and selected group is revoked when removed',()=>{
 const groups=[{id:4,name:'Infrastructure',description:'Lab work'},{id:8,name:'Support',description:'Queues'}];
 assert.deepEqual(filterGroupDirectory(groups,'lab',['name','description']).map(x=>x.id),[4]);
 assert.equal(retainGroupSelection(groups,4),4);
 assert.equal(retainGroupSelection(groups.slice(1),4),null);
});

test('confirmed group creation survives eventual directory refresh and numeric ID serialization',()=>{
 const groups=[{id:4},{id:8}];
 assert.deepEqual(selectConfirmedGroup(groups,'12',4),{selected:4,pending:12,confirmed:false});
 assert.deepEqual(selectConfirmedGroup([...groups,{id:12}],12,4),{selected:12,pending:null,confirmed:true});
 for(const value of [null,true,' 12','01',0,-1,1.5,Infinity])assert.equal(validatedGroupId(value),null);
});

test('directory traverses all pages before alphabetical sorting and creation confirmation',async()=>{
 const calls=[];const first=Array.from({length:250},(_,i)=>({id:i+1,name:'Existing '+i}));const created={id:251,name:'A new group'};
 const groups=await loadGroupDirectory(async after=>{calls.push(after);return after===0?{groups:first,nextAfter:250}:{groups:[created],nextAfter:null};});
 assert.deepEqual(calls,[0,250]);assert.equal(groups.length,251);assert.equal(groups[0].id,251);assert.equal(selectConfirmedGroup(groups,251,null).confirmed,true);
});
test('directory rejects incomplete, non-advancing and invalid pages',async()=>{
 await assert.rejects(()=>loadGroupDirectory(async()=>({groups:[],nextAfter:10})),/cursor/);
 await assert.rejects(()=>loadGroupDirectory(async()=>({groups:[{id:1},{id:1}],nextAfter:null})),/order/);
 await assert.rejects(()=>loadGroupDirectory(async()=>({groups:[{id:1}],nextAfter:1}),{maxPages:1}),/too large/);
 await assert.rejects(()=>loadGroupDirectory(async()=>({groups:[{id:1}]})),/cursor/);
});

test('compact directory does not mount an unopened or revoked conversation',()=>{
 assert.deepEqual(groupPaneVisibility(true,false,true),{directory:true,conversation:false});
 assert.deepEqual(groupPaneVisibility(true,true,true),{directory:false,conversation:true});
 assert.deepEqual(groupPaneVisibility(true,true,false),{directory:true,conversation:false});
 assert.deepEqual(groupPaneVisibility(false,false,true),{directory:true,conversation:true});
});
