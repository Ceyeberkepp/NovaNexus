import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {chatStickers,makeStickerFile} from './chat-stickers.mjs';

test('built-in sticker catalog has unique safe identifiers and labels',()=>{
 assert.equal(chatStickers.length,6);
 assert.equal(new Set(chatStickers.map(s=>s.id)).size,chatStickers.length);
 for(const s of chatStickers){
  assert.match(s.id,/^[a-z0-9-]+$/);
  assert.ok(s.label&&s.glyph);
  assert.match(s.color,/^#[a-f0-9]{6}$/i);
  assert.match(s.ink,/^#[a-f0-9]{6}$/i);
 }
});
test('unknown stickers and unavailable rendering are rejected',async()=>{
 await assert.rejects(makeStickerFile('missing',{}),/unavailable/);
 await assert.rejects(makeStickerFile('hello',{createElement:()=>({getContext:()=>null})}),/unavailable/);
});
test('local sticker output uses the existing PNG attachment contract',async()=>{
 const previous=globalThis.File;
 if(!previous)globalThis.File=File;
 try{
  const calls=[];
  const context={beginPath(){},arc(){},fill(){},fillText(value){calls.push(value)}};
  const canvas={getContext:()=>context,toBlob(callback,type){assert.equal(type,'image/png');callback(new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type}));}};
  const file=await makeStickerFile('hello',{createElement(tag){assert.equal(tag,'canvas');return canvas}});
  assert.equal(canvas.width,256);assert.equal(canvas.height,256);
  assert.equal(file.name,'nexus-sticker-hello.png');assert.equal(file.type,'image/png');
  assert.deepEqual(calls,['👋','Hello']);
 }finally{if(!previous)delete globalThis.File;}
});
