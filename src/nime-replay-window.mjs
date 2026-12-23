// Call accept only AFTER successful authentication by the transport.
// One instance per session direction and key epoch; sequence must not wrap.
export function createReplayWindow({size=1024}={}){
 if(!Number.isInteger(size)||size<32||size>4096)throw Error('Invalid window');
 let highest=-1,seen=new Set();
 const valid=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
 function eligible(n){return valid(n)&&n>highest-size&&!seen.has(n);}
 function accept(n){
  if(!eligible(n))return false;
  if(n>highest){highest=n;for(const old of seen)if(old<=highest-size)seen.delete(old);}
  seen.add(n);return true;
 }
 return {eligible,accept,report:()=>({highest,remembered:seen.size})};
}
