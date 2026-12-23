import test from 'node:test';
import assert from 'node:assert/strict';
import {availableRtpVideoCodecs,probeNimeCapabilities,probeVideoEncoding} from './nime-capabilities.mjs';
test('deduplicates media codecs and excludes retransmission formats',()=>{
 const sender={getCapabilities:()=>({codecs:['video/H264','video/H264','video/VP8','video/rtx'].map(mimeType=>({mimeType}))})};
 assert.deepEqual(availableRtpVideoCodecs(sender),['h264','vp8']);
});
test('capability probes preserve unknowns',async()=>{
 assert.equal(await probeNimeCapabilities(),null);
 assert.deepEqual(await probeVideoEncoding({encodingInfo:async()=>{throw Error('unsupported API')}},'h264',1280,720,30,2500000),{supported:null,smooth:null,powerEfficient:null});
 const result=await probeNimeCapabilities({sender:{getCapabilities:()=>({codecs:[{mimeType:'video/VP8'}]})},mediaCapabilities:{encodingInfo:async()=>({supported:true,smooth:false})}});
 assert.deepEqual(result,[{codec:'vp8',supported:true,smooth:false,powerEfficient:null}]);
});
