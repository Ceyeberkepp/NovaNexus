import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeGroupMessages,applyGroupEdits} from './group-message-revisions.mjs';
const original={id:1,text:'before',priority:'normal',revision:0,sender:3};
test('edits preserve message identity and ignore old revisions',()=>{
 const updated=applyGroupEdits([original],[{id:1,text:'after',priority:'urgent',revision:2},{id:1,text:'stale',priority:'normal',revision:1},{id:99,text:'unloaded',priority:'important',revision:1}]);
 assert.deepEqual(updated,[{...original,text:'after',priority:'urgent',revision:2}]);
 assert.deepEqual(mergeGroupMessages(updated,[original]),updated);
});
test('new messages remain ordered and edits never add unread rows',()=>{
 const rows=mergeGroupMessages([original],[{id:4,text:'new'},{id:2,text:'another'}]);
 assert.deepEqual(rows.map(m=>m.id),[1,2,4]);
 assert.equal(applyGroupEdits(rows,[{id:99,text:'other',revision:1,priority:'normal'}]),rows);
});
