const nativeTabs=Object.freeze({chat:'chats',calls:'calls',schedule:'schedule',groups:'groups',assistant:'ai'});
export function launchTarget(app){
 if(app?.enabled!==true)return null;
 if(app.kind==='native'&&Object.prototype.hasOwnProperty.call(nativeTabs,app.key)&&nativeTabs[app.key]===app.tab)return {tab:app.tab};
 if(app.kind==='external'){
  try{const url=new URL(app.url);if(url.protocol==='https:'&&!url.username&&!url.password)return {url:url.href};}catch{}
 }
 return null;
}
export function availableApps(apps){
 return Array.isArray(apps)?apps.filter(app=>launchTarget(app)): [];
}
export function filterApps(apps,{query='',category='all',added=false}={}){
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return availableApps(apps).filter(app=>(!added||app.added===true)&&(category==='all'||app.category===category)&&tokens.every(token=>[app.name,app.description,app.publisher,app.category].some(value=>String(value??'').toLowerCase().includes(token))));
}
export function pinnedApps(apps){return availableApps(apps).filter(app=>app.added===true&&app.pinned===true);}

// Group apps are approved external links only; native workspace routes are not group attachments.
export function groupAppSections(apps,query=''){
 const eligible=filterApps(apps,{query}).filter(app=>launchTarget(app)?.url);
 return {attached:eligible.filter(app=>app.added===true),available:eligible.filter(app=>app.added!==true)};
}
