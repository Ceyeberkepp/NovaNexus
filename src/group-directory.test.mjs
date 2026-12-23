import test from 'node:test';
import assert from 'node:assert/strict';
import {filterGroupDirectory,retainGroupSelection,validatedGroupId,selectConfirmedGroup} from './group-directory.mjs';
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
