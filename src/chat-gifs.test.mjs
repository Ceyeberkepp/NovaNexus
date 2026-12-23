import test from 'node:test';
import assert from 'node:assert/strict';
import {chatGifs,findChatGifs,makeChatGifFile} from './chat-gifs.mjs';
test('bundled GIFs are searchable and have distinct IDs',()=>{
 assert.equal(chatGifs.length,12);
 assert.equal(new Set(chatGifs.map(g=>g.id)).size,12);
 assert.deepEqual(findChatGifs('gratitude').map(g=>g.id),['thanks']);
 assert.deepEqual(findChatGifs('nonexistent'),[]);
 assert.deepEqual(findChatGifs('morning greeting').map(g=>g.id),['good-morning']);
 assert.deepEqual(findChatGifs('great job').map(g=>g.id),['nice-work']);
});
test('picker produces bounded GIF attachments without the filesystem',async()=>{
 for(const gif of chatGifs){
  const file=makeChatGifFile(gif.id);
  assert.equal(file.type,'image/gif');
  assert.ok(file.size>0&&file.size<10*1024*1024);
  assert.equal(await file.slice(0,6).text(),'GIF89a');
  const bytes=new Uint8Array(await file.arrayBuffer());
  assert.equal(bytes.at(-1),0x3b);
  assert.ok(countFrames(bytes)>1, gif.id+' must actually animate');
 }
 assert.throws(()=>makeChatGifFile('unknown'),/unavailable/);
});

function countFrames(bytes){
 let pos=13,count=0;
 if(bytes[10]&128)pos+=3*(2**((bytes[10]&7)+1));
 function skipBlocks(){while(pos<bytes.length){const size=bytes[pos++];if(!size)return;pos+=size;}throw Error('Malformed GIF subblocks');}
 while(pos<bytes.length){
  const block=bytes[pos++];
  if(block===0x3b)return count;
  if(block===0x21){pos++;skipBlocks();continue;}
  if(block!==0x2c)throw Error('Malformed GIF image descriptor');
  count++;
  const packed=bytes[pos+8];pos+=9;
  if(packed&128)pos+=3*(2**((packed&7)+1));
  pos++;skipBlocks();
 }
 throw Error('GIF missing trailer');
}
