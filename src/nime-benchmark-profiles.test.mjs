import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmarkConfig,compareBenchmarkRuns} from './nime-benchmark-profiles.mjs';
test('explicit 4K60 profile and unsupported inputs',()=>{
 const config=benchmarkConfig('2160p60','h264');
 assert.deepEqual(config,{width:3840,height:2160,fps:60,bitrate:24000000,codec:'avc1.420034'});
 assert.throws(()=>benchmarkConfig('8k','h264'));
 assert.throws(()=>benchmarkConfig('720p30','unknown'));
});
test('comparison requires matching complete runs and explicit preferences',()=>{
 const base={status:'complete',frameIntegrity:true,submittedFrames:30,decodedFrames:30,codec:'h264',profile:'1080p60',encodeMs:100,decodeMs:50};
 const hw={...base,accelerationRequested:'prefer-hardware'};
 const sw={...base,accelerationRequested:'prefer-software',encodeMs:200,decodeMs:100};
 assert.equal(compareBenchmarkRuns(hw,sw).encodeRatio,2);
 assert.equal(compareBenchmarkRuns(hw,{...sw,profile:'2160p60'}).status,'insufficient-evidence');
 assert.equal(compareBenchmarkRuns(hw,{...sw,decodedFrames:29}).status,'insufficient-evidence');
});
