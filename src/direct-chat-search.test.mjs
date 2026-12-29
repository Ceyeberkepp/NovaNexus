import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {filterDirectChatMessages,normalizeDirectChatQuery} from './direct-chat-search.mjs';
const messages=[{id:1,text:'Hello   world'},{id:2,text:'Meeting attachment',attachment:{name:'Report.pdf'}},{id:3,text:'nexus:giphy:v1:AbC123'},{id:4,text:'',attachment:{name:'Photo.PNG'}}];
test('search is case-insensitive, whitespace-normalized and includes captions and filenames',()=>{
 assert.equal(normalizeDirectChatQuery('  HELLO  WORLD  '),'hello world');
 assert.deepEqual(filterDirectChatMessages(messages,'hello world').map(m=>m.id),[1]);
 assert.deepEqual(filterDirectChatMessages(messages,'report.pdf').map(m=>m.id),[2]);
 assert.deepEqual(filterDirectChatMessages(messages,'meeting').map(m=>m.id),[2]);
 assert.deepEqual(filterDirectChatMessages(messages,'photo.png').map(m=>m.id),[4]);
});
test('GIF has a searchable label without exposing opaque references',()=>{
 assert.deepEqual(filterDirectChatMessages(messages,'GIF').map(m=>m.id),[3]);
 assert.deepEqual(filterDirectChatMessages(messages,'abc123'),[]);
});
test('blank search restores the loaded thread in original order',()=>{
 assert.equal(filterDirectChatMessages(messages,'   '),messages);
 assert.deepEqual(filterDirectChatMessages(messages,'nothing'),[]);
});

// The direct-chat search merge previously removed this import while the
// message editor still referenced it. Vite can build an undefined identifier.
test('direct-chat edit action imports its GIF classifier',()=>{
 const app=readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
 assert.match(app,/import\s*\{[^}]*\bparseGifReference\b[^}]*\}\s*from\s*['"]\.\/giphy-chat\.mjs['"]/);
 assert.match(app,/!parseGifReference\(msg\.text\)/);
});
