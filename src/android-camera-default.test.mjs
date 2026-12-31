import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraSelection,cameraPreviewConstraints,cameraProfile,actualCameraProfile} from './media-quality.mjs';
const android={userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel) Chrome/132'};
const ios={userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'};
const desktop={userAgent:'Mozilla/5.0 (X11; Linux x86_64)'};
test('Android default uses the front camera without an SDK default-device conflict',()=>{
 assert.deepEqual(cameraSelection({},android),{deviceId:{},facingMode:'user'});
 assert.deepEqual(cameraSelection({callVideoDevice:'default'},android),{deviceId:{},facingMode:'user'});
 assert.deepEqual(cameraSelection({callVideoDevice:'rear-id'},android),{deviceId:'rear-id'});
 assert.deepEqual(cameraSelection({},ios),{});assert.deepEqual(cameraSelection({},desktop),{});
});
test('Android prejoin and settings request front-facing Full HD at 30 FPS',()=>{
 assert.deepEqual(cameraPreviewConstraints({},android),{width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30},facingMode:{ideal:'user'}});
 assert.deepEqual(cameraPreviewConstraints({callVideoDevice:'rear-id',callQuality:'1080p',callFrameRate:'60'},android),{width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:60},deviceId:{ideal:'rear-id'}});
});
test('automatic Full HD target and bitrate remain unchanged on Android, desktop and Apple',()=>{
 for(const device of [android,desktop,ios]){
  const preview=cameraPreviewConstraints({},device);
  assert.equal(preview.width.ideal,1920);assert.equal(preview.height.ideal,1080);assert.equal(preview.frameRate.ideal,30);
 }
 assert.equal(cameraProfile('auto').maxBitrate,6000000);
 assert.equal(actualCameraProfile('auto',{width:1920,height:1080,frameRate:30},true).maxBitrate,6000000);
});
