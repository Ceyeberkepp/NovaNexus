import test from 'node:test';
import assert from 'node:assert/strict';
import {adviseCodec} from './nime-codec-advisor.mjs';
const good={codec:'vp8',supported:true,smooth:true,powerEfficient:true};
test('known good current codec is retained',()=>assert.deepEqual(adviseCodec([good],'video/VP8'),{status:'retain-current',candidate:null}));
test('only explicit unfavorable capability permits a candidate',()=>{
 assert.equal(adviseCodec([good,{codec:'h264',supported:true,smooth:null,powerEfficient:null}],'video/H264').status,'insufficient-evidence');
 assert.deepEqual(adviseCodec([good,{codec:'h264',supported:true,smooth:true,powerEfficient:false}],'video/H264'),{status:'candidate-for-controlled-test',candidate:'vp8'});
});
test('unknown current codec or incomplete alternative cannot authorize a switch',()=>{
 assert.equal(adviseCodec([good],'video/AV1').candidate,null);
 assert.equal(adviseCodec([{codec:'h264',supported:true,smooth:false},{codec:'av1',supported:true,smooth:true,powerEfficient:null}],'video/H264').candidate,null);
 assert.equal(adviseCodec(null,'video/H264').status,'insufficient-evidence');
});
