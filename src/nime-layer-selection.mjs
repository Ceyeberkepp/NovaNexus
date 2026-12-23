export function createLayerSelector({layers=[{id:'low',bps:250000},{id:'mid',bps:1000000},{id:'high',bps:3000000}],reserveBps=128000}={}){
 if(!Array.isArray(layers)||!layers.length||layers.length>8||!Number.isInteger(reserveBps)||reserveBps<0||reserveBps>1000000||!layers.every(l=>typeof l.id==='string'&&l.id.length>0&&l.id.length<=32&&Number.isInteger(l.bps)&&l.bps>0&&l.bps<=24000000)||new Set(layers.map(l=>l.id)).size!==layers.length)throw Error('Invalid layers');
 const sorted=layers.map(l=>({...l})).sort((a,b)=>a.bps-b.bps);let current=-1,good=0;
 function update(availableBps){
  if(!Number.isFinite(availableBps)||availableBps<0)return {layer:current<0?null:sorted[current].id,changed:false};
  const budget=Math.max(0,availableBps*.8-reserveBps);let target=-1;
  for(let i=0;i<sorted.length;i++)if(sorted[i].bps<=budget)target=i;
  const prev=current;
  if(target<current){current=target;good=0;}
  else if(target>current){if(++good>=3){current++;good=0;}}
  else good=0;
  return {layer:current<0?null:sorted[current].id,changed:prev!==current};
 }
 return {update};
}
