import test from 'node:test';
import assert from 'node:assert/strict';
import {findGroupEmojis,insertGroupEmoji} from './group-expression.mjs';
test('emoji search supports keywords and direct glyphs',()=>{
 assert.deepEqual(findGroupEmojis('thumb up').map(x=>x[0]),['👍']);
 assert.deepEqual(findGroupEmojis('🚀').map(x=>x[0]),['🚀']);
 assert.equal(findGroupEmojis('nonexistent').length,0);
});
test('selection replacement uses UTF-16 caret and enforces server byte limit',()=>{
 assert.deepEqual(insertGroupEmoji('Hello world','👋',6,11),{text:'Hello 👋',caret:8});
 assert.equal(insertGroupEmoji('x'.repeat(3999),'😀',3999,3999),null);
 assert.equal(insertGroupEmoji('😀','👍',1,1),null);
});
