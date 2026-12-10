import test from 'node:test';
import assert from 'node:assert/strict';
import {actualCameraProfile,migrateCameraMode,mobileFallbackLayers} from './media-quality.mjs';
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

test('60 fps is opt-in and budgets actual delivered capture',()=>{
 assert.equal(actualCameraProfile('1080p',{width:1920,height:1080,frameRate:60},true,'60').frameRate,60);
 assert.equal(actualCameraProfile('1080p',{width:1920,height:1080,frameRate:60},true,'60').maxBitrate,9000000);
 assert.equal(actualCameraProfile('1080p',{width:1920,height:1080,frameRate:30},true,'60').maxBitrate,6000000);
 assert.equal(actualCameraProfile('1080p',{},true,'60').frameRate,30);
 assert.equal(actualCameraProfile('1080p',{frameRate:60}).frameRate,30);
});

test('legacy mobile false default migrates once; explicit new choices survive',()=>{
 assert.equal(migrateCameraMode({callSingleStream:false},true).callSingleStream,null);
 assert.equal(migrateCameraMode({callSingleStream:false,callCameraModeVersion:1},true).callSingleStream,false);
 assert.equal(migrateCameraMode({callSingleStream:false},false).callSingleStream,false);
 assert.equal(migrateCameraMode({callSingleStream:true},true).callSingleStream,true);
});
test('mobile fallback does not compete with the HD primary',()=>{
 assert.deepEqual(mobileFallbackLayers([[640,360,600000,24],[1280,720,3500000,30]]),[[640,360,600000,20]]);
 assert.deepEqual(mobileFallbackLayers([]),[]);
});
