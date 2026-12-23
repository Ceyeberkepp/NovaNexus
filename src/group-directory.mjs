export function filterGroupDirectory(items,query,fields){
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return items.filter(item=>tokens.every(token=>fields.some(field=>String(item[field]??'').toLowerCase().includes(token))));
}
export function retainGroupSelection(groups,id){
 return groups.some(group=>group.id===id)?id:null;
}
