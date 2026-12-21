import test from 'node:test';
import assert from 'node:assert/strict';
import {chatGifs,findChatGifs,makeChatGifFile} from './chat-gifs.mjs';
test('bundled GIFs are searchable and have distinct IDs',()=>{
 assert.equal(chatGifs.length,6);
 assert.equal(new Set(chatGifs.map(g=>g.id)).size,6);
 assert.deepEqual(findChatGifs('gratitude').map(g=>g.id),['thanks']);
 assert.deepEqual(findChatGifs('nonexistent'),[]);
});
test('picker produces bounded GIF attachments without the filesystem',async()=>{
 for(const gif of chatGifs){
  const file=makeChatGifFile(gif.id);
  assert.equal(file.type,'image/gif');
  assert.ok(file.size>0&&file.size<10*1024*1024);
  assert.equal(await file.slice(0,6).text(),'GIF89a');
  const bytes=new Uint8Array(await file.arrayBuffer());
  assert.equal(bytes.at(-1),0x3b);
 }
 assert.throws(()=>makeChatGifFile('unknown'),/unavailable/);
});
