import test from 'node:test';
import assert from 'node:assert/strict';
import {createGroupDraftStore} from './group-drafts.mjs';
test('isolates private drafts and preserves retry nonce across group switches',()=>{
 const drafts=createGroupDraftStore();
 drafts.set(4,' hello ');drafts.set(8,'other');
 assert.equal(drafts.rememberNonce(4,'hello',()=> 'original'),'original');
 assert.equal(drafts.get(8).text,'other');
 assert.equal(drafts.rememberNonce(4,'hello',()=> 'new'),'original');
 drafts.set(4,'hello  ');assert.equal(drafts.get(4).nonce,'original');
 drafts.set(4,'updated');assert.equal(drafts.get(4).nonce,null);
 assert.throws(()=>drafts.rememberNonce(4,'hello',()=> 'new'),/changed/);
 drafts.clear(4);assert.equal(drafts.get(4).text,'');
});
test('prunes removed memberships and bounds storage within the mounted user',()=>{
 const a=createGroupDraftStore({limit:2}),b=createGroupDraftStore();
 a.set(1,'one');a.set(2,'two');a.set(3,'three');
 assert.equal(a.get(1).text,'');assert.equal(b.get(3).text,'');
 a.prune([3]);assert.equal(a.get(2).text,'');assert.equal(a.get(3).text,'three');
 a.set(3,'');assert.equal(a.get(3).text,'');
});

test('priority persists per draft and changes invalidate retry nonce',()=>{
 const drafts=createGroupDraftStore();
 drafts.set(4,'hello','important');assert.equal(drafts.get(4).priority,'important');
 assert.equal(drafts.rememberNonce(4,'hello',()=> 'first','important'),'first');
 drafts.set(4,'hello','urgent');assert.equal(drafts.get(4).nonce,null);
 assert.equal(drafts.rememberNonce(4,'hello',()=> 'second','urgent'),'second');
 assert.throws(()=>drafts.rememberNonce(4,'hello',()=> 'third','normal'),/changed/);
});
