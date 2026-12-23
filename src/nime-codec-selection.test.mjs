import test from 'node:test';
import assert from 'node:assert/strict';
import {rankLabCodecs} from './nime-codec-selection.mjs';
const trial=(codec,ms,extra={})=>({codec,profile:'720p30',width:1280,height:720,targetFps:30,accelerationRequested:'no-preference',status:'complete',frameIntegrity:true,submittedFrames:30,decodedFrames:30,encodeMs:ms,decodeMs:ms,bytes:1000,...extra});
const pair=(codec,ms)=>[trial(codec,ms),trial(codec,ms)];
test('candidate must outperform matched baseline by 20 percent with headroom',()=>{
 const result=rankLabCodecs([...pair('h264',900),...pair('vp8',500)],{currentCodec:'h264'});
 assert.equal(result.candidate,'vp8');
 assert.equal(rankLabCodecs([...pair('h264',600),...pair('vp8',550)],{currentCodec:'h264'}).status,'retain-current');
});
test('requires two complete recent runs and retains failure evidence',()=>{
 const base=pair('h264',900);
 assert.equal(rankLabCodecs([...base,trial('av1',300)],{currentCodec:'h264'}).candidate,null);
 assert.equal(rankLabCodecs([...base,...pair('av1',300),trial('av1',300,{status:'timeout'})],{currentCodec:'h264'}).candidate,null);
 assert.equal(rankLabCodecs([...base,...pair('av1',300).map(r=>({...r,accelerationRequested:'prefer-hardware'}))],{currentCodec:'h264'}).candidate,null);
});
test('no verified baseline or target throughput means no candidate',()=>{
 assert.equal(rankLabCodecs(pair('vp9',300),{currentCodec:'h264'}).status,'insufficient-baseline');
 assert.equal(rankLabCodecs([...pair('h264',1500),...pair('vp8',1200)],{currentCodec:'h264'}).candidate,null);
});
