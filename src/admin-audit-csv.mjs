// Keep untrusted audit values as literal spreadsheet text, including cells
// that begin with whitespace/control characters followed by a formula marker.
export function auditCSVCell(value){
 let text=String(value??'');
 if(/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
export function filterAuditLogs(logs,{query='',category='all'}={}){
 const needle=query.trim().toLowerCase();
 return logs.filter(l=>(category==='all'||String(l.event).startsWith(category))&&
  [l.event,l.actor,l.target].some(v=>String(v??'').toLowerCase().includes(needle)));
}
export function auditCSV(logs){
 return [['Time','Event','Actor','Target'],...logs.map(l=>[l.created_at,l.event,l.actor,l.target])]
  .map(row=>row.map(auditCSVCell).join(',')).join('\r\n');
}
