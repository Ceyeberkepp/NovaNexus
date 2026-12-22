import test from 'node:test';
import assert from 'node:assert/strict';
import {gifReference,parseGifReference,giphyUrl,giphyItem,safeGiphyMedia,requestGiphy,normalizeGiphyQuery} from './giphy-chat.mjs';
test('persist only bounded opaque IDs and reject arbitrary URLs or markup',()=>{
 assert.equal(parseGifReference(gifReference('abc123')),'abc123');
 for(const value of ['https://example.test','abc/def','<script>','a'.repeat(65)])assert.throws(()=>gifReference(value),/Invalid/);
 assert.equal(parseGifReference('hello nexus:giphy:v1:abc'),null);
});
test('provider API routes use fixed origin and a workplace rating',()=>{
 const u=new URL(giphyUrl('client-key',{query:'hello & goodbye'}));
 assert.equal(u.origin,'https://api.giphy.com');assert.equal(u.pathname,'/v1/gifs/search');assert.equal(u.searchParams.get('q'),'hello & goodbye');assert.equal(u.searchParams.get('rating'),'pg');
 assert.equal(new URL(giphyUrl('client-key')).pathname,'/v1/gifs/trending');
 assert.equal(new URL(giphyUrl('client-key',{id:'abc'})).pathname,'/v1/gifs/abc');
});
test('render only unmodified HTTPS GIPHY media with acceptable rating',()=>{
 const url='https://media2.giphy.com/media/abc/giphy.gif?cid=hello';
 assert.equal(safeGiphyMedia(url),url);
 for(const unsafe of ['http://media.giphy.com/a','https://media.giphy.com.example.test/a','https://user@media.giphy.com/a','https://media.giphy.com:444/a'])assert.equal(safeGiphyMedia(unsafe),null);
 assert.equal(giphyItem({id:'abc',rating:'r',images:{fixed_width:{url}}},true),null);
 assert.deepEqual(giphyItem({id:'abc',rating:'pg',title:'Hello',images:{fixed_width:{url}}},true),{id:'abc',label:'Hello',url});
});
test('search calls provider directly with no credentials or application referrer',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 globalThis.fetch=async(url,options)=>{assert.match(url,/^https:\/\/api\.giphy\.com\//);assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');return new Response(JSON.stringify({data:[]}));};
 assert.deepEqual(await requestGiphy('client-key'),[]);
});

test('trim empty search terms to trending and bound provider queries',()=>{
 assert.equal(normalizeGiphyQuery('   '),'');
 assert.equal(new URL(giphyUrl('client-key',{query:'  '})).pathname,'/v1/gifs/trending');
 assert.equal(new URL(giphyUrl('client-key',{query:'  hello  '})).searchParams.get('q'),'hello');
 assert.equal(normalizeGiphyQuery('a'.repeat(60)).length,50);
});
