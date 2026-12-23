export function makeParity(parts){
 if(!Array.isArray(parts)||parts.length<2||parts.length>8||!parts.every(p=>p instanceof Uint8Array&&p.length>0&&p.length<=1200))throw Error('Invalid parity group');
 const lengths=parts.map(p=>p.length),parity=new Uint8Array(Math.max(...lengths));
 for(const p of parts)for(let j=0;j<p.length;j++)parity[j]^=p[j];
 return {lengths,parity};
}
export function recoverParity(parts,{lengths,parity}={}){
 if(!Array.isArray(parts)||!Array.isArray(lengths)||parts.length!==lengths.length||lengths.length<2||lengths.length>8||!lengths.every(n=>Number.isInteger(n)&&n>0&&n<=1200)||!(parity instanceof Uint8Array)||parity.length!==Math.max(...lengths))return null;
 const missing=[];for(let i=0;i<parts.length;i++){if(parts[i]===null)missing.push(i);else if(!(parts[i] instanceof Uint8Array)||parts[i].length!==lengths[i])return null;}
 if(missing.length!==1)return null;
 const out=parity.slice();for(const p of parts)if(p)for(let j=0;j<p.length;j++)out[j]^=p[j];
 const i=missing[0];if(out.subarray(lengths[i]).some(v=>v!==0))return null;return {index:i,data:out.slice(0,lengths[i])};
}
