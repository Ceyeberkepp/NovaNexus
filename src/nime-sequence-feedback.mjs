export function createSequenceFeedback({graceMs=30,maxGap=128}={}){
 if(!Number.isInteger(graceMs)||graceMs<10||graceMs>500||!Number.isInteger(maxGap)||maxGap<1||maxGap>512)throw Error('Invalid feedback limits');
 const missing=new Map();let highest=-1,last=-Infinity;
 function clock(now){if(!Number.isFinite(now)||now<last)throw Error('Nonmonotonic clock');last=now;}
 function receive(seq,now){clock(now);if(!Number.isInteger(seq)||seq<0||seq>0xffffffff)return false;if(highest<0){highest=seq;return true;}if(seq<=highest)return missing.delete(seq);if(seq-highest>maxGap+1){missing.clear();highest=seq;return true;}for(let i=highest+1;i<seq;i++)missing.set(i,{first:now,next:now+graceMs,retries:0});highest=seq;for(const k of missing.keys())if(k<highest-maxGap)missing.delete(k);return true;}
 function due(now){clock(now);const out=[];for(const [seq,m] of missing){if(now-m.first>=500||m.retries>=2){missing.delete(seq);continue;}if(now>=m.next&&out.length<32){out.push(seq);m.retries++;m.next=now+graceMs;}}return out;}
 return {receive,due,report:()=>({highest,missing:missing.size})};
}
