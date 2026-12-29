export function launchTarget(app){
 if(app?.enabled!==true)return null;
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

// Personal and group catalogs contain approved external links only.
export function groupAppSections(apps,query=''){
 const eligible=filterApps(apps,{query}).filter(app=>launchTarget(app)?.url);
 return {attached:eligible.filter(app=>app.added===true),available:eligible.filter(app=>app.added!==true)};
}

/** Setup templates, not published integrations. The administrator supplies
 * the real HTTPS deployment URL and separately approves each link. */
export const cyveraxSuiteTemplates=Object.freeze([
 {id:'lightnas',name:'LightNAS',description:'Storage, virtualization and infrastructure management.'},
 {id:'lightnas-control',name:'LightNAS Control Center',description:'Central management of LightNAS installations.'},
 {id:'novacloud',name:'NovaCloud',description:'Cloud infrastructure and workload management.'},
 {id:'horus',name:'Eye of Horus',description:'Cybersecurity and infrastructure visibility.'},
 {id:'novastaff',name:'NovaStaff',description:'Recruiting and staffing operations.'},
 {id:'loadradar',name:'LoadRadar',description:'Infrastructure monitoring and performance insights.'},
 {id:'novamail',name:'Nova Mail',description:'Email and calendar workspace.'},
 {id:'reforge',name:'ReForge',description:'Data imaging and recovery workflows.'},
 {id:'jobfinder',name:'JobFinderAI',description:'AI-assisted job search workflows.'},
 {id:'accounts',name:'Cyverax Accounts',description:'Central account and identity portal.'},
 {id:'support',name:'Cyverax Support',description:'Customer support and ticketing portal.'},
 {id:'licensing',name:'Cyverax Licensing',description:'Licenses and subscriptions portal.'},
 {id:'labs',name:'Cyverax Labs',description:'Research and experimental product portal.'},
 {id:'trust',name:'Cyverax Trust Center',description:'Security, privacy and compliance information.'}
].map(Object.freeze));
export function suiteTemplateForm(id){
 const entry=cyveraxSuiteTemplates.find(item=>item.id===id);
 return entry?{name:entry.name,description:entry.description,publisher:'Cyverax',url:''}:null;
}
export function unconfiguredSuiteTemplates(apps){
 const configured=new Set((Array.isArray(apps)?apps:[]).filter(a=>a.kind==='external').map(a=>String(a.name??'').trim().toLowerCase()));
 return cyveraxSuiteTemplates.filter(t=>!configured.has(t.name.toLowerCase()));
}
