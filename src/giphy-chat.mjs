// GIPHY returns media directly to the browser. Only opaque IDs are persisted in chat.
const pattern=/^[a-zA-Z0-9]{1,64}$/;
const prefix='nexus:giphy:v1:';
export function gifReference(id){if(typeof id!=='string'||!pattern.test(id))throw Error('Invalid GIPHY ID');return prefix+id;}
export function parseGifReference(text){if(typeof text!=='string'||!text.startsWith(prefix))return null;const id=text.slice(prefix.length);return pattern.test(id)?id:null;}
export function normalizeGiphyQuery(query){return typeof query==='string'?query.trim().slice(0,50):'';}
const pageSize=24;
const maxOffset=query=>query?4999:499;
export function giphyUrl(key,{query='',id,offset=0}={}){
 query=normalizeGiphyQuery(query);
 if(typeof key!=='string'||!key.trim())throw Error('GIPHY is not configured');
 if(id!==undefined&&(typeof id!=='string'||!pattern.test(id)))throw Error('Invalid GIPHY ID');
 if(!id&&(!Number.isSafeInteger(offset)||offset<0||offset>maxOffset(query)))throw Error('Invalid GIPHY page offset');
 const endpoint=id?'/'+id:query?'/search':'/trending';
 const url=new URL('https://api.giphy.com/v1/gifs'+endpoint);
 url.searchParams.set('api_key',key);if(!id){url.searchParams.set('rating','pg');url.searchParams.set('limit',String(pageSize));if(offset)url.searchParams.set('offset',String(offset));if(query)url.searchParams.set('q',query.slice(0,50));}
 return url.href;
}
export function safeGiphyMedia(raw){
 if(typeof raw!=='string')return null;
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(u.hostname==='media.giphy.com'||/^media[0-9]+\.giphy\.com$/.test(u.hostname))?raw:null;}catch{return null;}
}
export function giphyItem(item,preview=false){
 if(!item||typeof item.id!=='string'||!pattern.test(item.id)||!['g','pg'].includes(item.rating))return null;
 const names=preview?['fixed_width','fixed_height','downsized']:['downsized_medium','downsized','fixed_width'];
 const url=names.map(name=>safeGiphyMedia(item.images?.[name]?.url)).find(Boolean);
 return url?{id:item.id,label:String(item.title||'GIF').slice(0,180),url}:null;
}
async function fetchGiphy(key,options,signal){
 const r=await fetch(giphyUrl(key,options),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal});
 if(!r.ok)throw Error(r.status===429?'GIPHY rate limit reached; try again later.':'GIPHY is temporarily unavailable.');
 return r.json();
}
export async function requestGiphy(key,options={},signal){
 const data=await fetchGiphy(key,options,signal);
 if(options.id){const item=giphyItem(data.data);return item?.id===options.id?item:null;}
 if(!Array.isArray(data.data))throw Error('Invalid GIPHY response');
 // Preserve provider ordering; malformed/unsafe renditions are not rendered.
 return data.data.map(item=>giphyItem(item,true));
}

// Keep provider ordering, including unavailable slots, and move the cursor by
// returned records rather than rendered GIFs. Stop on malformed metadata.
export async function requestGiphyPage(key,{query='',offset=0}={},signal){
 query=normalizeGiphyQuery(query);
 const data=await fetchGiphy(key,{query,offset},signal);
 if(!Array.isArray(data.data)||data.data.length>pageSize)throw Error('Invalid GIPHY response');
 const items=data.data.map(item=>giphyItem(item,true));
 const p=data.pagination,count=items.length,next=offset+count;
 const valid=p?.offset===offset&&p?.count===count&&count>0&&next<=maxOffset(query);
 const more=Number.isSafeInteger(p?.total_count)?next<p.total_count:count===pageSize;
 return {items,nextOffset:valid&&more?next:null};
}

// Late image errors must never replace a newer message or retry result.
export function failGiphyImage(state,{id,key,attempt,url}){
 return state.id===id&&state.key===key&&state.attempt===attempt&&state.item?.url===url?{...state,item:null,failed:true}:state;
}

// A successful empty key means disabled by configuration. Transport, auth and
// malformed-response failures must never be reported as "not configured".
export async function requestGiphyConfig(scope,signal){
 if(!['direct','group'].includes(scope))throw Error('Invalid GIF scope');
 const response=await fetch('/api/messages/giphy/config?scope='+encodeURIComponent(scope),{credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(!response.ok)throw Error('GIPHY configuration is temporarily unavailable.');
 const data=await response.json();
 if(typeof data?.key!=='string'||data.key.length>128)throw Error('Invalid GIPHY configuration response.');
 return data.key.trim();
}
