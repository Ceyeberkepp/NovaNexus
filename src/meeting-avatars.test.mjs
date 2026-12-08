import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profileImage,avatarInitials,workspaceParticipantIds} from './meeting-avatars.mjs';
test('profile image is restricted to owned inline formats',()=>{
 assert.equal(profileImage('data:image/jpeg;base64,YQ=='),'data:image/jpeg;base64,YQ==');
 for(const bad of ['https://example.com/avatar','data:image/svg+xml;base64,YQ==','data:image/png;base64,invalid_',''])assert.equal(profileImage(bad),'');
});
test('initials cover omitted and repeated whitespace',()=>{
 assert.equal(avatarInitials(' Gustavo   Vargas '),'GV');assert.equal(avatarInitials('Administrator'),'A');assert.equal(avatarInitials(''),'?' );
});
test('workspace identities exclude guests and self',()=>{
 assert.deepEqual(workspaceParticipantIds([{identity:'1'},{identity:'2'},{identity:'2'},{identity:'guest_abc'},{identity:'33'}],1),['2','33']);
});
