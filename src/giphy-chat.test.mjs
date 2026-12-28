import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {gifReference,parseGifReference,giphyUrl,giphyItem,safeGiphyMedia,requestGiphy,normalizeGiphyQuery,requestGiphyPage,failGiphyImage,requestGiphyConfig} from './giphy-chat.mjs';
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

test('page offsets are bounded separately for trending and search',()=>{
 assert.equal(new URL(giphyUrl('key',{offset:499})).searchParams.get('offset'),'499');
 assert.equal(new URL(giphyUrl('key',{query:'cat',offset:4999})).searchParams.get('offset'),'4999');
 for(const offset of [-1,500,1.5,NaN])assert.throws(()=>giphyUrl('key',{offset}),/offset/);
 assert.throws(()=>giphyUrl('key',{query:'cat',offset:5000}),/offset/);
});
test('pagination consumes all provider records even when some renditions are unsafe',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const media='https://media.giphy.com/a.gif';let payload={data:[{id:'abc',rating:'pg',images:{fixed_width:{url:media}}},{id:'bad',rating:'r'}],pagination:{offset:24,count:2,total_count:40}};
 globalThis.fetch=async(url,opts)=>{assert.equal(new URL(url).searchParams.get('offset'),'24');assert.equal(opts.credentials,'omit');return new Response(JSON.stringify(payload));};
 const page=await requestGiphyPage('key',{query:'cat',offset:24});assert.equal(page.nextOffset,26);assert.equal(page.items.length,2);assert.equal(page.items[1],null);
 payload={...payload,pagination:{offset:24,count:2,total_count:26}};assert.equal((await requestGiphyPage('key',{query:'cat',offset:24})).nextOffset,null);
 payload={...payload,pagination:{offset:0,count:2,total_count:40}};assert.equal((await requestGiphyPage('key',{query:'cat',offset:24})).nextOffset,null);
});

test('failed media rendition is retryable and late errors leave new results intact',()=>{
 const state={id:'abc',key:'client-key',attempt:2,item:{url:'https://media.giphy.com/a.gif',label:'GIF'},failed:false};
 const error={id:state.id,key:state.key,attempt:state.attempt,url:state.item.url};
 assert.deepEqual(failGiphyImage(state,error),{...state,item:null,failed:true});
 for(const mismatch of [{id:'other'},{key:'rotated'},{attempt:1},{url:'https://media.giphy.com/b.gif'}])assert.equal(failGiphyImage(state,{...error,...mismatch}),state);
});

test('configuration distinguishes a disabled provider from HTTP or malformed responses',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 let response=new Response(JSON.stringify({key:''}));const signal=new AbortController().signal;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/messages/giphy/config?scope=group');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');assert.equal(options.signal,signal);return response;};
 assert.equal(await requestGiphyConfig('group',signal),'');
 response=new Response(JSON.stringify({key:' public-key '}));assert.equal(await requestGiphyConfig('group',signal),'public-key');
 for(const status of [401,403,503]){response=new Response('{}',{status});await assert.rejects(()=>requestGiphyConfig('group',signal),/unavailable/);}
 response=new Response('{}');await assert.rejects(()=>requestGiphyConfig('group',signal),/Invalid/);
 response=new Response(JSON.stringify({key:'a'.repeat(129)}));await assert.rejects(()=>requestGiphyConfig('group',signal),/Invalid/);
 await assert.rejects(()=>requestGiphyConfig('invalid',signal),/scope/);
});

// Verify the policy served by our HTTPS proxy permits the exact browser API
// and media origins while keeping the rest of the policy restricted.
test('deployed CSP matches the GIPHY API and media host allowlist',()=>{
 const caddy=readFileSync(new URL('../Caddyfile',import.meta.url),'utf8');
 const policy=caddy.match(/Content-Security-Policy "([^"]+)"/)?.[1];assert.ok(policy);
 const directives=Object.fromEntries(policy.split(';').map(p=>{const [name,...values]=p.trim().split(/\s+/);return [name,values]}));
 assert.deepEqual(directives['connect-src'],["'self'",'https://api.giphy.com']);
 const hosts=['media.giphy.com',...Array.from({length:10},(_,i)=>'media'+i+'.giphy.com')];
 assert.deepEqual(directives['img-src'],["'self'",'data:','blob:',...hosts.map(h=>'https://'+h)]);
 for(const host of hosts)assert.ok(safeGiphyMedia('https://'+host+'/media/test.gif'));
 for(const host of ['media12.giphy.com','api.giphy.com','www.giphy.com','media2.giphy.com.example.test'])assert.equal(safeGiphyMedia('https://'+host+'/media/test.gif'),null);
 assert.deepEqual(directives['default-src'],["'self'"]);assert.deepEqual(directives['script-src'],["'self'"]);assert.deepEqual(directives['object-src'],["'none'"]);
 assert.deepEqual(directives['frame-ancestors'],["'none'"]);
});
