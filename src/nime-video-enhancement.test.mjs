import test from 'node:test';
import assert from 'node:assert/strict';
import {createVideoEnhancer} from './nime-video-enhancement.mjs';
const frame=(values)=>new Uint8ClampedArray(values.flatMap((v,i)=>[v,v,v,i+100]));
test('disabled processing preserves exact pixels and alpha',()=>{
 const e=createVideoEnhancer({width:2,height:2,denoise:0,detail:0});
 const a=frame([10,20,80,255]),b=frame([255,8,99,20]);
 assert.deepEqual(e.process(a),a);
 assert.deepEqual(e.process(b),b);
 assert.equal(e.report().frames,2);
});
test('small temporal fluctuations attenuate while large motion is retained',()=>{
 const e=createVideoEnhancer({width:1,height:1,denoise:1,detail:0});
 e.process(frame([100]));
 const next=e.process(frame([104]));
 assert.ok(next[0]>=100&&next[0]<104);
 assert.deepEqual(e.process(frame([200])),frame([200]));
 e.reset();
 assert.deepEqual(e.process(frame([100])),frame([100]));
});
test('bounded sharpening retains alpha and source input',()=>{
 const e=createVideoEnhancer({width:3,height:1,denoise:0,detail:1});
 const input=frame([100,130,100]);const copy=input.slice();
 const out=e.process(input);
 assert.ok(out[4]>130&&out[4]<=142);
 assert.deepEqual(input,copy);
 assert.deepEqual([out[3],out[7],out[11]],[100,101,102]);
});
test('rejects unbounded or invalid frame geometry',()=>{
 assert.throws(()=>createVideoEnhancer({width:7680,height:4320}));
 const e=createVideoEnhancer({width:2,height:2});
 assert.throws(()=>e.process(new Uint8ClampedArray(4)));
});
