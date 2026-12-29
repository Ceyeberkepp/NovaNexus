// Per-mounted-user, in-memory group drafts. Never write message text to browser storage.
export function createGroupDraftStore({limit=100}={}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>200)throw Error('Invalid draft limit');
 const drafts=new Map();
 const key=id=>String(id);
 function get(id){const value=drafts.get(key(id));return value?{...value}:{text:'',nonce:null,priority:'normal'};}
 function set(id,text,priority='normal'){
  if(!['normal','important','urgent'].includes(priority))throw Error('Invalid priority');
  if(typeof text!=='string'||text.length>4000)throw Error('Invalid draft');
  const k=key(id),previous=get(id);
  drafts.delete(k);
  if(!text)return;
  drafts.set(k,{text,priority,nonce:previous.text.trim()===text.trim()&&previous.priority===priority?previous.nonce:null});
  while(drafts.size>limit)drafts.delete(drafts.keys().next().value);
 }
 function rememberNonce(id,text,create,priority='normal'){
  const draft=get(id);
  if(draft.text.trim()!==text||draft.priority!==priority||!text)throw Error('Draft changed');
  if(draft.nonce)return draft.nonce;
  const nonce=create();drafts.set(key(id),{...draft,nonce});return nonce;
 }
 function clear(id){drafts.delete(key(id));}
 function prune(ids){const allowed=new Set(ids.map(key));for(const k of drafts.keys())if(!allowed.has(k))drafts.delete(k);}
 return {get,set,rememberNonce,clear,prune};
}
