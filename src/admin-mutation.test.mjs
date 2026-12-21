import test from 'node:test';
import assert from 'node:assert/strict';
import {completeAdminMutation} from './admin-mutation.mjs';

test('rejected writes keep input and skip the refresh',async()=>{
 let refreshed=false;
 const result=await completeAdminMutation(async()=>{throw Error('Permission denied');},async()=>{refreshed=true;});
 assert.deepEqual(result,{saved:false,refreshed:false,message:'Permission denied'});
 assert.equal(refreshed,false);
});
test('confirmed writes with failed reload warn against retrying',async()=>{
 let writes=0;
 const result=await completeAdminMutation(async()=>{writes++;},async()=>{throw Error('Offline');});
 assert.equal(writes,1);
 assert.equal(result.saved,true);
 assert.equal(result.refreshed,false);
 assert.match(result.message,/could not be refreshed/);
});
test('successful write and reload report a confirmed success',async()=>{
 const calls=[];
 const result=await completeAdminMutation(async()=>{calls.push('save');},async()=>{calls.push('refresh');});
 assert.deepEqual(calls,['save','refresh']);
 assert.equal(result.saved,true);
 assert.equal(result.refreshed,true);
});
