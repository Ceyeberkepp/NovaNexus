import test from 'node:test';
import assert from 'node:assert/strict';
import {mayManageGroup,groupDirectory} from './workspace-group-directory.mjs';

const users = [{id:11,name:'Zoe',role:'Regular'},{id:12,name:'Alice',role:'Regular'},{id:13,name:'Bob',role:'Admin'},{id:14,name:'Inactive',role:'Regular',active:false}];
test('delegation is restricted to a matching role on custom groups',()=>{
 const group={manager_manage_members:true,lead_manage_members:false};
 assert.equal(mayManageGroup({role:'Manager'},group),true);
 assert.equal(mayManageGroup({role:'Team Lead'},group),false);
 assert.equal(mayManageGroup({role:'Regular'},group),false);
 assert.equal(mayManageGroup({role:'Manager'},{...group,system_role:'Manager'}),false);
 assert.equal(mayManageGroup({role:'Team Lead'},{lead_manage_members:true}),true);
});
test('visible roster normalizes numeric/string IDs and filters add candidates',()=>{
 const result=groupDirectory({members_view:true,members:['11',11,13,99]},users);
 assert.deepEqual(result.roster.map(u=>u.name),['Bob','Member 99','Zoe']);
 assert.deepEqual(result.candidates.map(u=>u.id),[12]);
 assert.equal(result.visible,true);
});
test('hidden or unspecified visibility never renders roster data',()=>{
 for(const group of [{members_view:false,members:[11]},{members:[11]}]){
  const result=groupDirectory(group,users);
  assert.equal(result.visible,false);
  assert.deepEqual(result.roster,[]);
  assert.deepEqual(result.candidates.map(u=>u.id),[12,11]);
 }
});
