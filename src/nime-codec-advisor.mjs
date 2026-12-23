// Advisory only. A local probe cannot establish remote decoder or SFU support.
export function adviseCodec(capabilities,currentCodec){
 const current=typeof currentCodec==='string'?currentCodec.toLowerCase().replace(/^video\//,''):null;
 if(!Array.isArray(capabilities)||!current)return {status:'insufficient-evidence',candidate:null};
 const known=capabilities.filter(c=>c.supported===true&&c.smooth===true&&c.powerEfficient===true);
 const active=capabilities.find(c=>c.codec===current);
 if(!active)return {status:'insufficient-evidence',candidate:null};
 if(known.some(c=>c.codec===current))return {status:'retain-current',candidate:null};
 // Prefer the current codec unless its local capability is explicitly unfavorable.
 if(active.powerEfficient!==false&&active.smooth!==false&&active.supported!==false)return {status:'insufficient-evidence',candidate:null};
 const candidate=known.find(c=>['h264','vp8','vp9','av1','h265'].includes(c.codec));
 return candidate?{status:'candidate-for-controlled-test',candidate:candidate.codec}:{status:'retain-current',candidate:null};
}
