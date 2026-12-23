import {createCongestionFeedbackLab} from './nime-congestion-feedback-lab.mjs';

// Offline sender model only. No sockets, timers, production media or untrusted feedback.
export function createPacedCongestionLab({bytesPerSecond=240000,burstBytes=2400,congestionOptions}={}){
 if(!Number.isSafeInteger(bytesPerSecond)||bytesPerSecond<1200||bytesPerSecond>100000000||
    !Number.isSafeInteger(burstBytes)||burstBytes<1200||burstBytes>120000)throw Error('Invalid pacing limits');
 const congestion=createCongestionFeedbackLab(congestionOptions);
 let last=null,tokens=burstBytes,sentBytes=0,pacingBlocked=0,windowBlocked=0;
 function advance(now){
  if(!Number.isFinite(now)||now<0||(last!==null&&now<last))throw Error('Invalid clock');
  congestion.advance(now);
  if(last!==null)tokens=Math.min(burstBytes,tokens+(now-last)*bytesPerSecond/1000);
  last=now;
 }
 function send(sequence,size,now){
  if(!Number.isInteger(sequence)||sequence<0||sequence>0xffffffff||!Number.isInteger(size)||size<1||size>1200)return false;
  advance(now);
  if(tokens<size){pacingBlocked++;return false;}
  if(!congestion.send(sequence,size,now)){windowBlocked++;return false;}
  tokens-=size;sentBytes+=size;return true;
 }
 function acknowledge(sequence,now){advance(now);return congestion.acknowledge(sequence,now);}
 function delayFor(size,now){
  if(!Number.isInteger(size)||size<1||size>1200)throw Error('Invalid datagram size');
  advance(now);return Math.ceil(Math.max(0,size-tokens)*1000/bytesPerSecond);
 }
 function report(){return {availableBytes:Math.floor(tokens),sentBytes,pacingBlocked,windowBlocked,...congestion.report()};}
 return {send,acknowledge,advance,delayFor,report};
}
