// Remember successful consent per browser origin and device kind, never a denial.
// The browser remains the authority; a remembered grant is only a UI hint.
const key='novanexus.meeting.permissions.v1';
export function requiredPermissions(audioOnly=false){return audioOnly?['microphone']:['camera','microphone'];}
export function rememberPermission(storage,names){
 try{const previous=JSON.parse(storage.getItem(key)||'{}')||{};for(const name of names)previous[name]=true;storage.setItem(key,JSON.stringify(previous));}catch{}
}
export function forgetPermission(storage,names){
 try{const previous=JSON.parse(storage.getItem(key)||'{}')||{};for(const name of names)delete previous[name];storage.setItem(key,JSON.stringify(previous));}catch{}
}
export function rememberedPermission(storage,name){
 try{return JSON.parse(storage.getItem(key)||'{}')?.[name]===true;}catch{return false;}
}
export async function permissionDecision({names,query,storage}){
 const states=await Promise.all(names.map(async name=>{
  try{const p=await query(name);return ['granted','prompt','denied'].includes(p?.state)?p.state:'unknown';}catch{return 'unknown';}
 }));
 const denied=names.filter((_,i)=>states[i]==='denied');
 if(denied.length){forgetPermission(storage,denied);return 'request';}
 const granted=names.filter((_,i)=>states[i]==='granted');
 if(granted.length)rememberPermission(storage,granted);
 // Known prompt state can mean one-time browser permission expired. Skip the
 // duplicate app dialog for returning users; native capture still asks if needed.
 return names.every((name,i)=>states[i]==='granted'||rememberedPermission(storage,name))?'continue':'request';
}
