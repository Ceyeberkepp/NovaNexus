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
