import {createCongestionWindow} from './nime-congestion-window.mjs';
import {createTransportMetrics} from './nime-network-feedback-metrics.mjs';

// Offline sender accounting; caller must supply authenticated feedback and a monotonic clock.
export function createCongestionFeedbackLab({windowOptions,maxPending=512,timeoutMs=1000}={}){
 const window=createCongestionWindow(windowOptions);
 const metrics=createTransportMetrics({maxPending,timeoutMs});
 const pending=new Map();
 let last=-Infinity;
 function advance(now){
  if(!Number.isFinite(now)||now<0||now<last)throw Error('Invalid clock');
  last=now;
  metrics.advance(now);
  for(const [seq,sentAt] of pending){
   if(now-sentAt>=timeoutMs){window.loss(seq);pending.delete(seq);}
  }
 }
 function send(sequence,size,now){
  advance(now);
  if(pending.size>=maxPending||!window.send(sequence,size))return false;
  // Both controllers accept identical sequence and size domains; their capacity
  // and clocks are checked above before the first state change.
  if(!metrics.record(sequence,size,now))throw Error('Transport accounting invariant');
  pending.set(sequence,now);
  return true;
 }
 function acknowledge(sequence,now){
  advance(now);
  if(!pending.has(sequence))return false;
  if(!metrics.acknowledge(sequence,now)||!window.ack(sequence))throw Error('Transport accounting invariant');
  pending.delete(sequence);return true;
 }
 return {send,acknowledge,advance,report:()=>({window:window.report(),metrics:metrics.report()})};
}
