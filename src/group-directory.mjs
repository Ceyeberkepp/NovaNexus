export function filterGroupDirectory(items,query,fields){
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return items.filter(item=>tokens.every(token=>fields.some(field=>String(item[field]??'').toLowerCase().includes(token))));
}
export function retainGroupSelection(groups,id){
 return groups.some(group=>group.id===id)?id:null;
}

export function validatedGroupId(id){
 if(typeof id!=='number'&&!(typeof id==='string'&&/^[1-9]\d*$/.test(id)))return null;
 const value=Number(id);return Number.isSafeInteger(value)&&value>0?value:null;
}
export function selectConfirmedGroup(groups,pending,selected){
 const target=validatedGroupId(pending);
 const confirmed=target===null?null:groups.find(g=>validatedGroupId(g.id)===target);
 if(confirmed)return {selected:confirmed.id,pending:null,confirmed:true};
 return {selected:retainGroupSelection(groups,selected),pending:target,confirmed:false};
}

// Follow the membership-scoped keyset cursor; never report a partial directory
// as complete. Sort only once all pages have been validated.
export async function loadGroupDirectory(fetchPage,{maxPages=100}={}){
 const groups=[];let after=0;
 for(let page=0;page<maxPages;page++){
  const result=await fetchPage(after);
  if(!Array.isArray(result?.groups))throw Error('Invalid group directory response');
  let last=after;
  for(const group of result.groups){const id=validatedGroupId(group?.id);if(id===null||id<=last)throw Error('Invalid group directory order');groups.push(group);last=id;}
  if(result.nextAfter===null)return groups.sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''))||Number(a.id)-Number(b.id));
  if(validatedGroupId(result.nextAfter)!==last||last<=after)throw Error('Invalid group directory cursor');
  after=last;
 }
 throw Error('Group directory is too large to load completely');
}

// Desktop preserves the directory and conversation side by side; narrow screens
// only mount a selected conversation after the user opens it.
export function groupPaneVisibility(compact,conversationOpen,hasCurrent){
 const conversation=!compact||(conversationOpen&&hasCurrent);
 return {directory:!compact||!conversation,conversation};
}
