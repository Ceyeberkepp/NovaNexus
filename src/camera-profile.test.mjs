import test from 'node:test';
import assert from 'node:assert/strict';
import {actualCameraProfile} from './media-quality.mjs';
test('4K selection on a 720p capture does not duplicate full resolution layers',()=>{
 const p=actualCameraProfile('2160p',{width:1280,height:720,frameRate:30});
 assert.equal(p.maxBitrate,3500000);assert.deepEqual(p.layers.map(l=>l[1]),[180,360]);
});
test('portrait camera uses short edge, and mobile publishes at most two layers',()=>{
 const p=actualCameraProfile('2160p',{width:2160,height:3840,frameRate:24},true);
 assert.equal(p.maxBitrate,18000000);assert.equal(p.frameRate,24);assert.deepEqual(p.layers.map(l=>l[1]),[1080]);
});
test('actual capture cannot inflate the requested bitrate ceiling',()=>{
 assert.equal(actualCameraProfile('720p',{width:1920,height:1080}).maxBitrate,3500000);
});
test('unknown camera stats keep safe selected preference',()=>{
 assert.equal(actualCameraProfile('auto',{},true).maxBitrate,6000000);
});
